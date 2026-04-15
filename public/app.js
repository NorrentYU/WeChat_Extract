const DEFAULT_PROXY = "https://blue-recipe-8319.wangyoujia6.workers.dev/";

const state = {
  session: null,
  loginSessionId: null,
  loginMessage: "",
  qrNonce: 0,
  pollingLogin: false,
  searchQuery: "",
  searchResults: [],
  searchBegin: 0,
  hasMoreResults: false,
  isSelectingAccount: false,
  selectedAccount: null,
  proxy: localStorage.getItem("wxextract_proxy") || DEFAULT_PROXY,
  job: null,
  jobId: localStorage.getItem("wxextract_current_job") || "",
  jobPoller: null,
  exportDirHandle: null,
  exportFolderName: "尚未选择",
  exportState: {
    phase: "idle",
    completed: 0,
    total: 0,
    message: "等待开始",
  },
  logs: [],
};

const els = {
  sessionStatus: document.getElementById("sessionStatus"),
  logoutButton: document.getElementById("logoutButton"),
  stepList: document.getElementById("stepList"),
  progressStack: document.getElementById("progressStack"),
  summaryFacts: document.getElementById("summaryFacts"),
  logList: document.getElementById("logList"),
  qrStage: document.getElementById("qrStage"),
  loginButton: document.getElementById("loginButton"),
  accountPanel: document.getElementById("accountPanel"),
  searchForm: document.getElementById("searchForm"),
  searchInput: document.getElementById("searchInput"),
  resultList: document.getElementById("resultList"),
  loadMoreButton: document.getElementById("loadMoreButton"),
  selectedAccount: document.getElementById("selectedAccount"),
  proxyInput: document.getElementById("proxyInput"),
  pickFolderButton: document.getElementById("pickFolderButton"),
  folderName: document.getElementById("folderName"),
  startButton: document.getElementById("startButton"),
};

els.proxyInput.value = state.proxy;
els.searchInput.value = state.searchQuery;

function pushLog(message, tone = "muted") {
  const stamp = new Date().toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  state.logs = [{ stamp, message, tone }, ...state.logs].slice(0, 12);
  renderLogs();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!response.ok) {
    let errorMessage = `请求失败 (${response.status})`;
    try {
      const payload = await response.json();
      errorMessage = payload.error || payload.message || errorMessage;
    } catch (_error) {
      const text = await response.text();
      if (text) errorMessage = text;
    }
    throw new Error(errorMessage);
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return response.json();
  }
  return response.text();
}

function formatDateTime(value) {
  if (!value) return "--";
  return new Date(value).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatCompactDate(seconds) {
  const date = new Date(seconds * 1000);
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function sanitizeFilename(input) {
  return input
    .replace(/[^\u4e00-\u9fa5a-zA-Z0-9()（）_-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "article";
}

function renderSession() {
  if (state.session) {
    els.sessionStatus.textContent = `已登录 · ${state.session.nickname}`;
    els.logoutButton.hidden = false;
    els.accountPanel.innerHTML = `
      <div class="account-preview">
        <img src="${escapeHtml(state.session.avatar || "https://placehold.co/72x72?text=MP")}" alt="" />
        <div class="account-meta">
          <p class="title-row"><strong>${escapeHtml(state.session.nickname)}</strong></p>
          <p class="muted">登录有效期至 ${escapeHtml(formatDateTime(state.session.expiresAt))}</p>
        </div>
      </div>
    `;
  } else {
    els.sessionStatus.textContent = "未登录";
    els.logoutButton.hidden = true;
    els.accountPanel.innerHTML = `<p class="muted">登录成功后会显示当前公众号身份。</p>`;
  }
}

function renderQrStage() {
  if (!state.loginSessionId) {
    els.qrStage.innerHTML = `<p class="muted">点击开始登录后显示二维码。</p>`;
    delete els.qrStage.dataset.qrUrl;
    return;
  }

  const qrUrl = `/api/auth/qrcode?loginSessionId=${encodeURIComponent(state.loginSessionId)}&t=${state.qrNonce}`;
  const currentQrUrl = els.qrStage.dataset.qrUrl || "";
  if (currentQrUrl !== qrUrl || !els.qrStage.querySelector("img")) {
    els.qrStage.dataset.qrUrl = qrUrl;
    els.qrStage.innerHTML = `
      <div>
        <img src="${qrUrl}" alt="公众号登录二维码" />
        <p class="step-note muted" data-qr-note></p>
      </div>
    `;
  }

  const note = els.qrStage.querySelector("[data-qr-note]");
  if (note) {
    note.textContent = state.loginMessage || "等待扫码";
    note.className = `step-note ${state.session ? "success" : "muted"}`;
  }
}

function renderSelectedAccount() {
  if (state.isSelectingAccount) {
    els.selectedAccount.innerHTML = "";
    return;
  }

  if (!state.selectedAccount) {
    els.selectedAccount.innerHTML = `<div class="empty-state muted">选中公众号后，这里会固定显示本次提取目标。</div>`;
    return;
  }

  const account = state.selectedAccount;
  els.selectedAccount.innerHTML = `
    <div class="selected-account">
      <img src="${escapeHtml(account.round_head_img || "https://placehold.co/72x72?text=MP")}" alt="" />
      <div class="account-meta">
        <div class="title-row">
          <p><strong>${escapeHtml(account.nickname)}</strong></p>
          <span class="badge">本次目标</span>
        </div>
        <p class="muted">微信号：${escapeHtml(account.alias || "未设置")}</p>
        <p class="account-signature">${escapeHtml(account.signature || "未提供简介")}</p>
      </div>
    </div>
  `;
}

function renderSearchResults() {
  if (!state.session) {
    els.resultList.innerHTML = `<div class="empty-state muted">先登录，再搜索目标公众号。</div>`;
    els.loadMoreButton.hidden = true;
    return;
  }

  if (!state.searchResults.length) {
    if (state.isSelectingAccount && state.searchQuery) {
      els.resultList.innerHTML = `<div class="empty-state muted">没有找到匹配公众号，修改关键词后重试。</div>`;
    } else {
      els.resultList.innerHTML = `<div class="empty-state muted">输入公众号名称后开始搜索。</div>`;
    }
    els.loadMoreButton.hidden = true;
    return;
  }

  els.resultList.innerHTML = state.searchResults
    .map((account) => {
      const isSelected = state.selectedAccount?.fakeid === account.fakeid;
      return `
        <button
          class="account-result ${isSelected ? "is-selected" : ""}"
          type="button"
          data-account-id="${escapeHtml(account.fakeid)}"
        >
          <img src="${escapeHtml(account.round_head_img || "https://placehold.co/72x72?text=MP")}" alt="" />
          <div class="account-meta">
            <div class="title-row">
              <p><strong>${escapeHtml(account.nickname)}</strong></p>
              <span class="badge">${escapeHtml(account.service_type_name || "公众号")}</span>
            </div>
            <p class="muted">微信号：${escapeHtml(account.alias || "未设置")}</p>
            <p class="account-signature">${escapeHtml(account.signature || "未提供简介")}</p>
          </div>
        </button>
      `;
    })
    .join("");

  els.loadMoreButton.hidden = !state.hasMoreResults;
}

function renderProgress() {
  const job = state.job;
  const syncPercent = job
    ? Math.min(100, Math.round(((job.summary.syncedMessages || 0) / Math.max(job.summary.totalMessages || 1, 1)) * 100))
    : 0;
  const fetchPercent = job
    ? Math.min(100, Math.round(((job.summary.fetchCompleted || 0) / Math.max(job.summary.articleTotal || 1, 1)) * 100))
    : 0;
  const exportPercent = state.exportState.total
    ? Math.min(100, Math.round((state.exportState.completed / state.exportState.total) * 100))
    : state.exportState.phase === "done"
      ? 100
      : 0;

  els.progressStack.innerHTML = [
    { label: "同步进度", percent: syncPercent, value: job ? `${job.summary.syncedMessages}/${job.summary.totalMessages || "?"}` : "--" },
    { label: "抓取进度", percent: fetchPercent, value: job ? `${job.summary.fetchCompleted}/${job.summary.articleTotal || "?"}` : "--" },
    {
      label: "导出进度",
      percent: exportPercent,
      value: state.exportState.total ? `${state.exportState.completed}/${state.exportState.total}` : state.exportState.message,
    },
  ]
    .map(
      (block) => `
        <div class="progress-block">
          <div class="progress-row">
            <span>${escapeHtml(block.label)}</span>
            <span>${escapeHtml(block.value)}</span>
          </div>
          <div class="progress-bar"><div class="progress-fill" style="width: ${block.percent}%"></div></div>
        </div>
      `,
    )
    .join("");

  const facts = [];
  if (job) {
    facts.push(["当前阶段", job.stageLabel || job.phase]);
    facts.push(["目标公众号", job.account?.nickname || "--"]);
    facts.push(["六个月截止", formatCompactDate(job.cutoffTimestamp)]);
    facts.push(["抓取成功", String(job.summary.fetchSuccess || 0)]);
    facts.push(["抓取失败", String(job.summary.fetchFailed || 0)]);
    facts.push(["已删除", String(job.summary.fetchDeleted || 0)]);
  } else {
    facts.push(["当前阶段", "等待开始"]);
    facts.push(["目标公众号", state.selectedAccount?.nickname || "--"]);
    facts.push(["导出文件夹", state.exportFolderName]);
  }

  els.summaryFacts.innerHTML = facts
    .map(
      ([label, value]) => `
        <div class="fact-row">
          <span class="fact-label">${escapeHtml(label)}</span>
          <span class="fact-value">${escapeHtml(value)}</span>
        </div>
      `,
    )
    .join("");
}

function renderSteps() {
  const steps = [
    {
      title: "扫码登录",
      note: state.session ? `已登录 ${state.session.nickname}` : state.loginMessage || "等待开始",
      complete: Boolean(state.session),
      active: !state.session,
    },
    {
      title: "选择公众号",
      note: state.selectedAccount ? state.selectedAccount.nickname : "等待搜索结果",
      complete: Boolean(state.selectedAccount),
      active: Boolean(state.session) && !state.selectedAccount,
    },
    {
      title: "选择文件夹",
      note: state.exportFolderName,
      complete: Boolean(state.exportDirHandle),
      active: Boolean(state.selectedAccount) && !state.exportDirHandle,
    },
    {
      title: "自动同步",
      note: state.job ? `${state.job.summary.syncedMessages}/${state.job.summary.totalMessages || "?"}` : "等待开始",
      complete: state.job ? ["fetching", "ready_to_export", "completed"].includes(state.job.phase) : false,
      active: state.job?.phase === "syncing",
    },
    {
      title: "自动抓取",
      note: state.job ? `${state.job.summary.fetchCompleted}/${state.job.summary.articleTotal || "?"}` : "等待开始",
      complete: state.job ? ["ready_to_export", "completed"].includes(state.job.phase) : false,
      active: state.job?.phase === "fetching",
    },
    {
      title: "自动导出 Markdown",
      note: state.exportState.message,
      complete: state.exportState.phase === "done",
      active: ["exporting"].includes(state.exportState.phase),
    },
  ];

  els.stepList.innerHTML = steps
    .map(
      (step, index) => `
        <li class="step-item ${step.active ? "is-active" : ""} ${step.complete ? "is-complete" : ""}">
          <span class="step-dot">${step.complete ? "✓" : index + 1}</span>
          <div>
            <p class="step-title">${escapeHtml(step.title)}</p>
            <p class="step-note">${escapeHtml(step.note)}</p>
          </div>
        </li>
      `,
    )
    .join("");
}

function renderLogs() {
  if (!state.logs.length) {
    els.logList.innerHTML = `<div class="empty-state muted">运行中的状态和异常会显示在这里。</div>`;
    return;
  }

  els.logList.innerHTML = state.logs
    .map(
      (entry) => `
        <div class="log-entry ${entry.tone}">
          <div class="log-time">${escapeHtml(entry.stamp)}</div>
          <div>${escapeHtml(entry.message)}</div>
        </div>
      `,
    )
    .join("");
}

function renderControls() {
  els.folderName.textContent = state.exportFolderName;
  els.startButton.disabled = !state.session || !state.selectedAccount || !state.exportDirHandle || Boolean(state.job && ["syncing", "fetching"].includes(state.job.phase));
}

function renderAll() {
  renderSession();
  renderQrStage();
  renderSelectedAccount();
  renderSearchResults();
  renderProgress();
  renderSteps();
  renderLogs();
  renderControls();
}

async function loadSession() {
  try {
    const payload = await api("/api/session");
    state.session = payload.session;
    if (state.session) {
      pushLog(`会话已恢复：${state.session.nickname}`, "success");
    }
  } catch (error) {
    state.isSelectingAccount = false;
    pushLog(error.message, "danger");
  } finally {
    renderAll();
  }
}

async function beginLogin() {
  if (state.session) return;

  try {
    const payload = await api("/api/auth/session/start", { method: "POST" });
    state.loginSessionId = payload.loginSessionId;
    state.loginMessage = "二维码已生成，等待扫码";
    state.qrNonce = Date.now();
    state.pollingLogin = true;
    pushLog("登录二维码已生成", "accent");
    renderAll();
    pollLoginStatus();
  } catch (error) {
    state.loginMessage = error.message;
    pushLog(error.message, "danger");
    renderAll();
  }
}

async function finalizeLogin() {
  const payload = await api("/api/auth/finalize", {
    method: "POST",
    body: JSON.stringify({ loginSessionId: state.loginSessionId }),
  });
  state.session = payload.session;
  state.loginSessionId = null;
  state.loginMessage = "登录成功";
  state.pollingLogin = false;
  pushLog(`登录成功：${payload.session.nickname}`, "success");
  renderAll();
}

async function pollLoginStatus() {
  if (!state.loginSessionId || !state.pollingLogin) return;

  try {
    const payload = await api(`/api/auth/status?loginSessionId=${encodeURIComponent(state.loginSessionId)}`);
    const status = Number(payload.status);
    if (status === 0) {
      state.loginMessage = "等待扫码";
    } else if (status === 1) {
      state.loginMessage = "已确认，正在登录";
      renderAll();
      await finalizeLogin();
      return;
    } else if (status === 2 || status === 3) {
      state.loginMessage = "二维码已过期，正在刷新";
      state.qrNonce = Date.now();
      renderAll();
    } else if (status === 4 || status === 6) {
      state.loginMessage = "扫码成功，等待确认";
    } else if (status === 5) {
      state.loginMessage = "该账号尚未绑定邮箱";
    }
  } catch (error) {
    state.loginMessage = error.message;
    pushLog(error.message, "danger");
    state.pollingLogin = false;
  }

  renderAll();
  if (state.loginSessionId && state.pollingLogin && !state.session) {
    window.setTimeout(pollLoginStatus, 2000);
  }
}

async function logout() {
  try {
    await api("/api/logout", { method: "POST" });
    state.session = null;
    state.loginSessionId = null;
    state.searchResults = [];
    state.selectedAccount = null;
    state.job = null;
    state.jobId = "";
    localStorage.removeItem("wxextract_current_job");
    pushLog("已退出登录", "warning");
  } catch (error) {
    pushLog(error.message, "danger");
  } finally {
    renderAll();
  }
}

async function searchAccounts(loadMore = false) {
  if (!state.session) {
    pushLog("请先登录公众号", "warning");
    return;
  }

  const keyword = els.searchInput.value.trim();
  if (!keyword) {
    pushLog("请输入公众号名称", "warning");
    return;
  }

  try {
    if (!loadMore) {
      state.isSelectingAccount = true;
      state.searchResults = [];
      state.searchBegin = 0;
      state.hasMoreResults = false;
      renderAll();
    }
    state.searchQuery = keyword;
    const payload = await api(`/api/accounts/search?keyword=${encodeURIComponent(keyword)}&begin=${state.searchBegin}`);
    state.searchResults = loadMore ? [...state.searchResults, ...payload.results] : payload.results;
    state.searchBegin += payload.results.length;
    state.hasMoreResults = payload.hasMore;
    pushLog(`已加载 ${payload.results.length} 条搜索结果`, "accent");
  } catch (error) {
    pushLog(error.message, "danger");
  } finally {
    renderAll();
  }
}

function selectAccount(fakeid) {
  const match = state.searchResults.find((item) => item.fakeid === fakeid);
  if (!match) return;
  state.selectedAccount = match;
  state.searchResults = [];
  state.searchBegin = 0;
  state.hasMoreResults = false;
  state.isSelectingAccount = false;
  pushLog(`已选中公众号：${match.nickname}`, "success");
  renderAll();
}

async function pickFolder() {
  if (!window.showDirectoryPicker) {
    pushLog("当前浏览器不支持目录选择，请使用 Chrome 或 Edge", "danger");
    return;
  }

  try {
    const handle = await window.showDirectoryPicker({ mode: "readwrite" });
    state.exportDirHandle = handle;
    state.exportFolderName = handle.name;
    pushLog(`已选择导出目录：${handle.name}`, "accent");
    renderAll();
    if (state.job?.phase === "ready_to_export" && state.exportState.phase !== "exporting") {
      await exportMarkdown(state.job.id);
    }
  } catch (error) {
    if (error?.name !== "AbortError") {
      pushLog(error.message, "danger");
    }
  }
}

function setJob(job) {
  state.job = job;
  state.jobId = job?.id || "";
  if (state.jobId) {
    localStorage.setItem("wxextract_current_job", state.jobId);
  } else {
    localStorage.removeItem("wxextract_current_job");
  }
  renderAll();
}

async function startExtraction() {
  if (!state.session || !state.selectedAccount) {
    pushLog("请先完成登录和公众号选择", "warning");
    return;
  }

  if (!state.exportDirHandle) {
    pushLog("请先选择导出文件夹", "warning");
    return;
  }

  state.proxy = els.proxyInput.value.trim() || DEFAULT_PROXY;
  localStorage.setItem("wxextract_proxy", state.proxy);

  try {
    state.exportState = {
      phase: "idle",
      completed: 0,
      total: 0,
      message: "等待同步完成",
    };
    const payload = await api("/api/jobs", {
      method: "POST",
      body: JSON.stringify({
        account: state.selectedAccount,
        proxy: state.proxy,
      }),
    });
    setJob(payload.job);
    pushLog(`提取任务已启动：${state.selectedAccount.nickname}`, "success");
    beginJobPolling();
  } catch (error) {
    pushLog(error.message, "danger");
  }
}

async function refreshJob() {
  if (!state.jobId) return;

  try {
    const payload = await api(`/api/jobs/${encodeURIComponent(state.jobId)}`);
    setJob(payload.job);

    if (payload.job.phase === "ready_to_export" && state.exportState.phase === "idle") {
      await exportMarkdown(payload.job.id);
    }

    if (["completed", "failed"].includes(payload.job.phase)) {
      stopJobPolling();
    }
  } catch (error) {
    stopJobPolling();
    pushLog(error.message, "danger");
  }
}

function beginJobPolling() {
  stopJobPolling();
  state.jobPoller = window.setInterval(refreshJob, 1200);
  refreshJob();
}

function stopJobPolling() {
  if (state.jobPoller) {
    window.clearInterval(state.jobPoller);
    state.jobPoller = null;
  }
}

function cleanupArticleDocument(document) {
  const removeSelectors = [
    "script",
    "style",
    "#js_top_ad_area",
    "#js_tags_preview_toast",
    "#content_bottom_area",
    "#js_pc_qr_code",
    "#wx_stream_article_slide_tip",
  ];
  removeSelectors.forEach((selector) => {
    document.querySelectorAll(selector).forEach((node) => node.remove());
  });

  document.querySelectorAll("img").forEach((img) => {
    if (!img.getAttribute("src") && img.getAttribute("data-src")) {
      img.setAttribute("src", img.getAttribute("data-src"));
    }
  });
}

function normalizeMarkdownText(value) {
  return String(value || "")
    .replace(/\u00a0/g, " ")
    .replace(/\r/g, "")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function rawHtmlToMarkdown(rawHtml) {
  const parser = new DOMParser();
  const document = parser.parseFromString(rawHtml, "text/html");
  cleanupArticleDocument(document);
  const articleRoot = document.querySelector("#js_content") || document.querySelector("#js_article") || document.body;
  const workingRoot = articleRoot.cloneNode(true);

  workingRoot.querySelectorAll("br").forEach((node) => {
    node.replaceWith(document.createTextNode("\n"));
  });

  workingRoot.querySelectorAll("img").forEach((node) => {
    const src = node.getAttribute("src") || node.getAttribute("data-src");
    const alt = node.getAttribute("alt") || "image";
    const token = src ? `\n![${alt}](${src})\n` : "\n";
    node.replaceWith(document.createTextNode(token));
  });

  workingRoot.querySelectorAll("a").forEach((node) => {
    const href = node.getAttribute("href");
    const label = normalizeMarkdownText(node.textContent || "");
    const token = href ? (label ? `${label} (${href})` : href) : label;
    node.replaceWith(document.createTextNode(token));
  });

  const blockSelectors = [
    "p",
    "section",
    "article",
    "blockquote",
    "li",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "figcaption",
    "pre",
    "tr",
    "table",
  ].join(",");

  workingRoot.querySelectorAll(blockSelectors).forEach((node) => {
    const firstText = node.firstChild?.nodeType === Node.TEXT_NODE ? node.firstChild.textContent || "" : "";
    if (!firstText.startsWith("\n")) {
      node.insertBefore(document.createTextNode("\n"), node.firstChild);
    }
    node.append(document.createTextNode("\n"));
  });

  return normalizeMarkdownText(workingRoot.textContent || "");
}

function buildFrontMatter(article) {
  const lines = [
    "---",
    `title: "${String(article.title || "").replaceAll('"', '\\"')}"`,
    `account: "${String(article.accountName || "").replaceAll('"', '\\"')}"`,
    `published_at: "${article.publishedAt || ""}"`,
    `url: "${article.link || ""}"`,
  ];
  if (article.author) lines.push(`author: "${String(article.author).replaceAll('"', '\\"')}"`);
  lines.push("---", "");
  return lines.join("\n");
}

async function exportMarkdown(jobId) {
  if (!state.exportDirHandle) {
    pushLog("任务已准备好导出，但没有可用的目录句柄", "danger");
    return;
  }

  try {
    const manifestPayload = await api(`/api/jobs/${encodeURIComponent(jobId)}/manifest`);
    const articles = manifestPayload.articles || [];
    const account = manifestPayload.account;
    state.exportState = {
      phase: "exporting",
      completed: 0,
      total: articles.length,
      message: "正在导出 Markdown",
    };
    renderAll();
    pushLog(`开始导出 ${articles.length} 篇文章`, "accent");

    const folderName = sanitizeFilename(account.nickname || "wechat-export");
    const targetDir = await state.exportDirHandle.getDirectoryHandle(folderName, { create: true });

    for (let index = 0; index < articles.length; index += 1) {
      const article = articles[index];
      const rawHtml = await api(`/api/jobs/${encodeURIComponent(jobId)}/articles/${encodeURIComponent(article.fileId)}`, {
        headers: { Accept: "text/html" },
      });
      const markdownBody = rawHtmlToMarkdown(rawHtml);
      const markdownFile = `${buildFrontMatter(article)}${markdownBody}\n`;
      const fileName = `${String(index + 1).padStart(3, "0")}-${formatCompactDate(article.createTime)}-${sanitizeFilename(article.title)}.md`;
      const fileHandle = await targetDir.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(markdownFile);
      await writable.close();

      state.exportState.completed = index + 1;
      state.exportState.message = `正在写入 ${index + 1}/${articles.length}`;
      renderAll();
    }

    await api(`/api/jobs/${encodeURIComponent(jobId)}/complete`, { method: "POST" });
    state.exportState = {
      phase: "done",
      completed: articles.length,
      total: articles.length,
      message: `已导出到 ${folderName}`,
    };
    pushLog(`导出完成：${folderName}`, "success");
    await refreshJob();
  } catch (error) {
    state.exportState.phase = "failed";
    state.exportState.message = error.message;
    pushLog(error.message, "danger");
  } finally {
    renderAll();
  }
}

els.loginButton.addEventListener("click", beginLogin);
els.logoutButton.addEventListener("click", logout);
els.searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  searchAccounts(false);
});
els.loadMoreButton.addEventListener("click", () => searchAccounts(true));
els.resultList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-account-id]");
  if (button) {
    selectAccount(button.dataset.accountId);
  }
});
els.pickFolderButton.addEventListener("click", pickFolder);
els.startButton.addEventListener("click", startExtraction);
els.proxyInput.addEventListener("change", () => {
  state.proxy = els.proxyInput.value.trim() || DEFAULT_PROXY;
  localStorage.setItem("wxextract_proxy", state.proxy);
});

renderAll();
loadSession().then(() => {
  if (state.jobId) {
    beginJobPolling();
  }
});
