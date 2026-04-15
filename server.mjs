import crypto from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 4318);
const USER_AGENT =
  process.env.WXEXTRACT_USER_AGENT ||
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";
const DEFAULT_PROXY = "https://blue-recipe-8319.wangyoujia6.workers.dev/";
const SESSION_COOKIE = "wxextract_auth";
const PUBLIC_DIR = path.join(__dirname, "public");
const RUNTIME_DIR = path.join(__dirname, ".runtime");
const JOB_DIR = path.join(RUNTIME_DIR, "jobs");
const SESSION_STORE = path.join(RUNTIME_DIR, "sessions.json");
const ARTICLE_PAGE_SIZE = 20;
const ACCOUNT_PAGE_SIZE = 5;
const FETCH_TIMEOUT_MS = 20_000;
const FETCH_RETRIES = 3;
const FETCH_CONCURRENCY = 4;

const state = {
  loginSessions: new Map(),
  sessions: new Map(),
  jobs: new Map(),
};

await ensureRuntime();
await loadSessions();

function nowIso() {
  return new Date().toISOString();
}

function sixMonthsAgoTimestamp() {
  const date = new Date();
  date.setMonth(date.getMonth() - 6);
  return Math.floor(date.getTime() / 1000);
}

async function ensureRuntime() {
  await fs.mkdir(JOB_DIR, { recursive: true });
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function parseCookies(header = "") {
  return header
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce((acc, part) => {
      const index = part.indexOf("=");
      if (index > -1) {
        const key = part.slice(0, index);
        const value = part.slice(index + 1);
        acc[key] = value;
      }
      return acc;
    }, {});
}

function parseSetCookieLine(line) {
  const [pair, ...rest] = line.split(";").map((part) => part.trim());
  const [name, ...valueParts] = pair.split("=");
  const attributes = {};
  for (const part of rest) {
    const [attrKey, ...attrValueParts] = part.split("=");
    attributes[attrKey.toLowerCase()] = attrValueParts.join("=") || true;
  }
  return {
    name,
    value: valueParts.join("="),
    attributes,
  };
}

function mergeCookieRecords(base = {}, setCookieLines = []) {
  const next = { ...base };
  for (const line of setCookieLines) {
    const parsed = parseSetCookieLine(line);
    next[parsed.name] = parsed;
  }
  return next;
}

function cookieHeaderFromRecords(records) {
  return Object.values(records)
    .filter((cookie) => cookie.value && cookie.value !== "EXPIRED")
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
}

function getCookieValue(records, name) {
  return records[name]?.value || "";
}

function responseJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function responseText(res, statusCode, text, extraHeaders = {}) {
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(text),
    ...extraHeaders,
  });
  res.end(text);
}

function responseFile(res, filePath, method = "GET") {
  const ext = path.extname(filePath).toLowerCase();
  const contentType =
    {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".json": "application/json; charset=utf-8",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".svg": "image/svg+xml",
    }[ext] || "application/octet-stream";

  res.writeHead(200, { "Content-Type": contentType });
  if (method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(filePath).pipe(res);
}

function requireSession(req, res) {
  const cookies = parseCookies(req.headers.cookie || "");
  const authKey = cookies[SESSION_COOKIE];
  if (!authKey) {
    responseJson(res, 401, { error: "未登录或登录已过期，请重新扫码登录" });
    return null;
  }

  const session = state.sessions.get(authKey);
  if (!session) {
    responseJson(res, 401, { error: "未登录或登录已过期，请重新扫码登录" });
    return null;
  }

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    state.sessions.delete(authKey);
    persistSessions().catch(console.error);
    responseJson(res, 401, { error: "登录会话已过期，请重新扫码登录" });
    return null;
  }

  return { authKey, session };
}

function getSessionFromRequest(req) {
  const cookies = parseCookies(req.headers.cookie || "");
  const authKey = cookies[SESSION_COOKIE];
  if (!authKey) return null;
  const session = state.sessions.get(authKey);
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    state.sessions.delete(authKey);
    persistSessions().catch(console.error);
    return null;
  }
  return { authKey, session };
}

async function loadSessions() {
  if (!existsSync(SESSION_STORE)) return;
  const payload = JSON.parse(await fs.readFile(SESSION_STORE, "utf8"));
  for (const session of payload) {
    if (new Date(session.expiresAt).getTime() > Date.now()) {
      state.sessions.set(session.authKey, session);
    }
  }
}

async function persistSessions() {
  await fs.writeFile(SESSION_STORE, JSON.stringify([...state.sessions.values()], null, 2));
}

async function fetchWeChat({ endpoint, method = "GET", query = {}, body, cookieHeader, parse = "json" }) {
  const url = new URL(endpoint);
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  });

  const headers = new Headers({
    Referer: "https://mp.weixin.qq.com/",
    Origin: "https://mp.weixin.qq.com",
    "User-Agent": USER_AGENT,
    "Accept-Encoding": "identity",
  });
  if (cookieHeader) headers.set("Cookie", cookieHeader);

  const response = await fetch(url, {
    method,
    headers,
    body: body ? new URLSearchParams(body).toString() : undefined,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: "follow",
  });

  if (parse === "buffer") {
    return {
      response,
      data: Buffer.from(await response.arrayBuffer()),
      setCookies: response.headers.getSetCookie(),
    };
  }

  if (parse === "text") {
    return {
      response,
      data: await response.text(),
      setCookies: response.headers.getSetCookie(),
    };
  }

  return {
    response,
    data: await response.json(),
    setCookies: response.headers.getSetCookie(),
  };
}

async function fetchLoginProfile(session) {
  const { data: html } = await fetchWeChat({
    endpoint: "https://mp.weixin.qq.com/cgi-bin/home",
    query: {
      t: "home/index",
      token: session.token,
      lang: "zh_CN",
    },
    cookieHeader: cookieHeaderFromRecords(session.cookies),
    parse: "text",
  });

  const nicknameMatch = html.match(/wx\.cgiData\.nick_name\s*?=\s*?"(?<nickname>[^"]+)"/);
  const avatarMatch = html.match(/wx\.cgiData\.head_img\s*?=\s*?"(?<avatar>[^"]+)"/);
  return {
    nickname: nicknameMatch?.groups?.nickname || "未命名公众号",
    avatar: avatarMatch?.groups?.avatar || "https://placehold.co/72x72?text=MP",
  };
}

function extractTokenFromRedirectUrl(redirectUrl) {
  return new URL(`https://localhost${redirectUrl}`).searchParams.get("token") || "";
}

async function createJob(account, proxy, session) {
  const id = crypto.randomUUID();
  const job = {
    id,
    phase: "queued",
    stageLabel: "已创建任务",
    account: {
      fakeid: account.fakeid,
      nickname: account.nickname,
      alias: account.alias || "",
      signature: account.signature || "",
      round_head_img: account.round_head_img || "",
      service_type_name: account.service_type_name || "公众号",
    },
    proxy: proxy || DEFAULT_PROXY,
    cutoffTimestamp: sixMonthsAgoTimestamp(),
    startedAt: nowIso(),
    updatedAt: nowIso(),
    currentItemTitle: "",
    error: "",
    articles: [],
    recentFailures: [],
    summary: {
      syncedMessages: 0,
      totalMessages: 0,
      articleTotal: 0,
      fetchCompleted: 0,
      fetchSuccess: 0,
      fetchFailed: 0,
      fetchDeleted: 0,
    },
  };
  state.jobs.set(id, job);
  await fs.mkdir(path.join(JOB_DIR, id, "articles"), { recursive: true });
  runWorkflowJob(job, session).catch((error) => {
    job.phase = "failed";
    job.stageLabel = "任务失败";
    job.error = error.message;
    job.updatedAt = nowIso();
    console.error(error);
  });
  return job;
}

function normalizeArticle(item, accountName) {
  return {
    title: item.title || "未命名文章",
    link: item.link,
    createTime: Number(item.create_time || 0),
    publishedAt: item.create_time ? new Date(Number(item.create_time) * 1000).toISOString() : "",
    author: item.author || "",
    digest: item.digest || "",
    appmsgid: item.appmsgid || "",
    itemidx: Number(item.itemidx || 1),
    accountName,
    status: "pending",
    fileId: "",
    error: "",
  };
}

async function fetchArticlePage(session, fakeid, begin = 0, keyword = "") {
  const { data } = await fetchWeChat({
    endpoint: "https://mp.weixin.qq.com/cgi-bin/appmsgpublish",
    query: {
      sub: keyword ? "search" : "list",
      search_field: keyword ? "7" : "null",
      begin,
      count: ARTICLE_PAGE_SIZE,
      query: keyword,
      fakeid,
      type: "101_1",
      free_publish_type: 1,
      sub_action: "list_ex",
      token: session.token,
      lang: "zh_CN",
      f: "json",
      ajax: 1,
    },
    cookieHeader: cookieHeaderFromRecords(session.cookies),
  });

  if (data?.base_resp?.ret !== 0) {
    throw new Error(data?.base_resp?.err_msg || "获取文章列表失败");
  }

  const publishPage = JSON.parse(data.publish_page || "{}");
  const publishList = Array.isArray(publishPage.publish_list) ? publishPage.publish_list.filter((item) => item.publish_info) : [];
  const articles = publishList.flatMap((item) => {
    const publishInfo = JSON.parse(item.publish_info || "{}");
    return Array.isArray(publishInfo.appmsgex) ? publishInfo.appmsgex : [];
  });

  return {
    publishPage,
    articles,
  };
}

function classifyHtml(html) {
  if (html.includes('id="js_article"') || html.includes("id='js_article'")) {
    return "success";
  }
  if (html.includes("该内容已被发布者删除") || html.includes("The content has been deleted by the author.")) {
    return "deleted";
  }
  if (html.includes("weui-msg__title") || html.includes("mesg-block")) {
    return "exception";
  }
  return "error";
}

async function fetchArticleThroughProxy(url, proxy) {
  const target = proxy && proxy.trim() ? proxy.trim() : DEFAULT_PROXY;
  const proxyUrl = `${target}${target.includes("?") ? "&" : "?"}url=${encodeURIComponent(url)}&headers=${encodeURIComponent(JSON.stringify({}))}`;
  const response = await fetch(proxyUrl, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`代理请求失败 (${response.status})`);
  }
  return response.text();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withConcurrency(items, limit, task) {
  const queue = [...items];
  const active = new Set();

  while (queue.length || active.size) {
    while (queue.length && active.size < limit) {
      const item = queue.shift();
      const promise = Promise.resolve(task(item)).finally(() => {
        active.delete(promise);
      });
      active.add(promise);
    }
    if (active.size) {
      await Promise.race(active);
    }
  }
}

async function runWorkflowJob(job, session) {
  job.phase = "syncing";
  job.stageLabel = "正在同步近六个月文章";
  job.updatedAt = nowIso();

  const articleMap = new Map();
  let begin = 0;
  let page = 0;

  while (true) {
    const { publishPage, articles } = await fetchArticlePage(session, job.account.fakeid, begin, "");
    if (!articles.length) break;

    for (const item of articles) {
      if (!item.link || articleMap.has(item.link)) continue;
      articleMap.set(item.link, normalizeArticle(item, job.account.nickname));
    }

    const messageCount = articles.filter((item) => Number(item.itemidx || 1) === 1).length || articles.length;
    begin += messageCount;
    page += 1;

    job.summary.syncedMessages = begin;
    job.summary.totalMessages = Number(publishPage.total_count || begin);
    job.stageLabel = `正在同步第 ${page} 页`;
    job.currentItemTitle = articles[0]?.title || "";
    job.updatedAt = nowIso();

    const lastArticle = articles.at(-1);
    if (!lastArticle) break;
    if (Number(lastArticle.create_time || 0) < job.cutoffTimestamp) break;
  }

  job.articles = [...articleMap.values()].sort((a, b) => b.createTime - a.createTime);
  job.summary.articleTotal = job.articles.length;
  job.phase = "fetching";
  job.stageLabel = "正在抓取文章内容";
  job.updatedAt = nowIso();

  await withConcurrency(job.articles, FETCH_CONCURRENCY, async (article) => {
    job.currentItemTitle = article.title;
    for (let attempt = 0; attempt < FETCH_RETRIES; attempt += 1) {
      try {
        const html = await fetchArticleThroughProxy(article.link, job.proxy);
        const result = classifyHtml(html);
        if (result === "success") {
          article.status = "success";
          article.fileId = crypto.createHash("sha1").update(article.link).digest("hex");
          await fs.writeFile(path.join(JOB_DIR, job.id, "articles", `${article.fileId}.html`), html, "utf8");
          job.summary.fetchSuccess += 1;
          break;
        }
        if (result === "deleted") {
          article.status = "deleted";
          article.error = "文章已删除";
          job.summary.fetchDeleted += 1;
          break;
        }
        throw new Error("文章内容解析失败");
      } catch (error) {
        if (attempt === FETCH_RETRIES - 1) {
          article.status = "failed";
          article.error = error.message;
          job.summary.fetchFailed += 1;
          job.recentFailures = [
            {
              title: article.title,
              reason: error.message,
            },
            ...job.recentFailures,
          ].slice(0, 6);
        } else {
          await sleep(1000 * (attempt + 1));
        }
      }
    }
    job.summary.fetchCompleted += 1;
    job.updatedAt = nowIso();
  });

  job.phase = "ready_to_export";
  job.stageLabel = "抓取完成，等待导出";
  job.currentItemTitle = "";
  job.updatedAt = nowIso();

  const manifest = {
    id: job.id,
    account: job.account,
    cutoffTimestamp: job.cutoffTimestamp,
    articles: job.articles.filter((article) => article.status === "success"),
  };
  await fs.writeFile(path.join(JOB_DIR, job.id, "manifest.json"), JSON.stringify(manifest, null, 2));
}

async function handleRequest(req, res) {
  const requestUrl = new URL(req.url, `http://${req.headers.host}`);
  const pathname = requestUrl.pathname;

  if ((req.method === "GET" || req.method === "HEAD") && (pathname === "/" || pathname === "/index.html")) {
    return responseFile(res, path.join(PUBLIC_DIR, "index.html"), req.method);
  }

  if ((req.method === "GET" || req.method === "HEAD") && [".css", ".js"].includes(path.extname(pathname))) {
    const filePath = path.join(PUBLIC_DIR, pathname.replace(/^\/+/, ""));
    if (existsSync(filePath)) return responseFile(res, filePath, req.method);
  }

  if (req.method === "GET" && pathname === "/api/session") {
    const sessionData = getSessionFromRequest(req);
    if (!sessionData) return responseJson(res, 200, { session: null });
    return responseJson(res, 200, {
      session: {
        nickname: sessionData.session.nickname,
        avatar: sessionData.session.avatar,
        expiresAt: sessionData.session.expiresAt,
      },
    });
  }

  if (req.method === "POST" && pathname === "/api/auth/session/start") {
    const loginSessionId = crypto.randomUUID();
    const sessionId = `${Date.now()}${Math.floor(Math.random() * 100)}`;
    const { data, setCookies } = await fetchWeChat({
      endpoint: "https://mp.weixin.qq.com/cgi-bin/bizlogin",
      method: "POST",
      query: {
        action: "startlogin",
      },
      body: {
        userlang: "zh_CN",
        redirect_url: "",
        login_type: 3,
        sessionid: sessionId,
        token: "",
        lang: "zh_CN",
        f: "json",
        ajax: 1,
      },
    });

    if (data?.base_resp?.ret !== 0) {
      return responseJson(res, 500, { error: data?.base_resp?.err_msg || "获取登录二维码失败" });
    }

    state.loginSessions.set(loginSessionId, {
      id: loginSessionId,
      cookies: mergeCookieRecords({}, setCookies.filter((line) => line.startsWith("uuid="))),
      createdAt: nowIso(),
    });

    return responseJson(res, 200, { loginSessionId });
  }

  if (req.method === "GET" && pathname === "/api/auth/qrcode") {
    const loginSessionId = requestUrl.searchParams.get("loginSessionId") || "";
    const loginSession = state.loginSessions.get(loginSessionId);
    if (!loginSession) return responseJson(res, 404, { error: "登录会话不存在或已失效" });

    const { response, data } = await fetchWeChat({
      endpoint: "https://mp.weixin.qq.com/cgi-bin/scanloginqrcode",
      query: {
        action: "getqrcode",
        random: Date.now(),
      },
      cookieHeader: cookieHeaderFromRecords(loginSession.cookies),
      parse: "buffer",
    });

    res.writeHead(200, {
      "Content-Type": response.headers.get("content-type") || "image/png",
      "Cache-Control": "no-store",
    });
    return res.end(data);
  }

  if (req.method === "GET" && pathname === "/api/auth/status") {
    const loginSessionId = requestUrl.searchParams.get("loginSessionId") || "";
    const loginSession = state.loginSessions.get(loginSessionId);
    if (!loginSession) return responseJson(res, 404, { error: "登录会话不存在或已失效" });

    const { data } = await fetchWeChat({
      endpoint: "https://mp.weixin.qq.com/cgi-bin/scanloginqrcode",
      query: {
        action: "ask",
        token: "",
        lang: "zh_CN",
        f: "json",
        ajax: 1,
      },
      cookieHeader: cookieHeaderFromRecords(loginSession.cookies),
    });

    return responseJson(res, 200, data);
  }

  if (req.method === "POST" && pathname === "/api/auth/finalize") {
    const { loginSessionId } = await readJsonBody(req);
    const loginSession = state.loginSessions.get(loginSessionId);
    if (!loginSession) return responseJson(res, 404, { error: "登录会话不存在或已失效" });

    const { data, setCookies } = await fetchWeChat({
      endpoint: "https://mp.weixin.qq.com/cgi-bin/bizlogin",
      method: "POST",
      query: {
        action: "login",
      },
      body: {
        userlang: "zh_CN",
        redirect_url: "",
        cookie_forbidden: 0,
        cookie_cleaned: 0,
        plugin_used: 0,
        login_type: 3,
        token: "",
        lang: "zh_CN",
        f: "json",
        ajax: 1,
      },
      cookieHeader: cookieHeaderFromRecords(loginSession.cookies),
    });

    const token = extractTokenFromRedirectUrl(data?.redirect_url || "");
    if (!token) {
      return responseJson(res, 500, { error: "登录失败，请稍后重试" });
    }

    const authKey = crypto.randomUUID().replaceAll("-", "");
    const session = {
      authKey,
      token,
      cookies: mergeCookieRecords(loginSession.cookies, setCookies),
      nickname: "",
      avatar: "",
      createdAt: nowIso(),
      updatedAt: nowIso(),
      expiresAt: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString(),
    };

    const profile = await fetchLoginProfile(session);
    session.nickname = profile.nickname;
    session.avatar = profile.avatar;

    state.sessions.set(authKey, session);
    state.loginSessions.delete(loginSessionId);
    await persistSessions();

    return responseJson(
      res,
      200,
      {
        session: {
          nickname: session.nickname,
          avatar: session.avatar,
          expiresAt: session.expiresAt,
        },
      },
      {
        "Set-Cookie": `${SESSION_COOKIE}=${authKey}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${4 * 24 * 60 * 60}`,
      },
    );
  }

  if (req.method === "POST" && pathname === "/api/logout") {
    const cookies = parseCookies(req.headers.cookie || "");
    const authKey = cookies[SESSION_COOKIE];
    if (authKey) {
      state.sessions.delete(authKey);
      await persistSessions();
    }
    return responseJson(
      res,
      200,
      { ok: true },
      { "Set-Cookie": `${SESSION_COOKIE}=EXPIRED; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` },
    );
  }

  if (req.method === "GET" && pathname === "/api/accounts/search") {
    const sessionData = requireSession(req, res);
    if (!sessionData) return;
    const keyword = requestUrl.searchParams.get("keyword") || "";
    const begin = Number(requestUrl.searchParams.get("begin") || 0);
    if (!keyword) return responseJson(res, 400, { error: "keyword 不能为空" });

    const { data } = await fetchWeChat({
      endpoint: "https://mp.weixin.qq.com/cgi-bin/searchbiz",
      query: {
        action: "search_biz",
        begin,
        count: ACCOUNT_PAGE_SIZE,
        query: keyword,
        token: sessionData.session.token,
        lang: "zh_CN",
        f: "json",
        ajax: 1,
      },
      cookieHeader: cookieHeaderFromRecords(sessionData.session.cookies),
    });

    if (data?.base_resp?.ret !== 0) {
      return responseJson(res, 500, { error: data?.base_resp?.err_msg || "搜索公众号失败" });
    }

    const results = (data.list || []).map((item) => ({
      fakeid: item.fakeid,
      nickname: item.nickname,
      alias: item.alias || "",
      signature: item.signature || "",
      round_head_img: item.round_head_img || "",
      service_type: item.service_type || 0,
      service_type_name: item.service_type === 2 ? "订阅号" : item.service_type === 1 ? "服务号" : "公众号",
    }));
    const hasMore = begin === 0 ? Number(data.total || 0) >= ACCOUNT_PAGE_SIZE : Number(data.total || 0) > 0;
    return responseJson(res, 200, { results, hasMore });
  }

  if (req.method === "POST" && pathname === "/api/jobs") {
    const sessionData = requireSession(req, res);
    if (!sessionData) return;
    const { account, proxy } = await readJsonBody(req);
    if (!account?.fakeid) return responseJson(res, 400, { error: "缺少公众号信息" });
    const job = await createJob(account, proxy || DEFAULT_PROXY, sessionData.session);
    return responseJson(res, 200, { job });
  }

  const jobMatch = pathname.match(/^\/api\/jobs\/([^/]+)$/);
  if (req.method === "GET" && jobMatch) {
    const job = state.jobs.get(jobMatch[1]);
    if (!job) return responseJson(res, 404, { error: "任务不存在" });
    return responseJson(res, 200, { job });
  }

  const manifestMatch = pathname.match(/^\/api\/jobs\/([^/]+)\/manifest$/);
  if (req.method === "GET" && manifestMatch) {
    const job = state.jobs.get(manifestMatch[1]);
    if (!job) return responseJson(res, 404, { error: "任务不存在" });
    return responseJson(res, 200, {
      account: job.account,
      articles: job.articles.filter((article) => article.status === "success"),
    });
  }

  const articleMatch = pathname.match(/^\/api\/jobs\/([^/]+)\/articles\/([^/]+)$/);
  if (req.method === "GET" && articleMatch) {
    const [, jobId, fileId] = articleMatch;
    const filePath = path.join(JOB_DIR, jobId, "articles", `${fileId}.html`);
    if (!existsSync(filePath)) return responseJson(res, 404, { error: "文章内容不存在" });
    const html = await fs.readFile(filePath, "utf8");
    return responseText(res, 200, html, { "Content-Type": "text/html; charset=utf-8" });
  }

  const completeMatch = pathname.match(/^\/api\/jobs\/([^/]+)\/complete$/);
  if (req.method === "POST" && completeMatch) {
    const job = state.jobs.get(completeMatch[1]);
    if (!job) return responseJson(res, 404, { error: "任务不存在" });
    job.phase = "completed";
    job.stageLabel = "导出完成";
    job.updatedAt = nowIso();
    return responseJson(res, 200, { ok: true, job });
  }

  return responseJson(res, 404, { error: "未找到请求资源" });
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    console.error(error);
    responseJson(res, 500, { error: error.message || "服务器异常" });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`WeChat extract workflow running at http://${HOST}:${PORT}`);
});
