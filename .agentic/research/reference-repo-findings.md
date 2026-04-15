# Research Note: Reference Repo Findings

## Research Question

- Which parts of `wechat-article-exporter` are essential to reproduce the user's requested one-flow experience?

## Distilled Findings

- The reference project is a `Nuxt 3` app with browser-side storage and a small set of server routes that proxy WeChat management endpoints.
- QR login is driven by three backend steps:
  - `bizlogin?action=startlogin` to establish the `uuid` cookie.
  - `scanloginqrcode?action=getqrcode` to render the QR code.
  - `scanloginqrcode?action=ask` plus `bizlogin?action=login` to finish login and persist cookies plus token.
- Public account search uses `https://mp.weixin.qq.com/cgi-bin/searchbiz` with the logged-in session token.
- Article sync uses `https://mp.weixin.qq.com/cgi-bin/appmsgpublish` and increments `begin` by the number of top-level pushes (`itemidx === 1`), not by the number of flattened articles.
- Article HTML fetching is routed through a proxy node using the request format:
  - `proxy?url=<encoded-url>&headers=<encoded-json>`
- The downloader marks articles as `success`, `deleted`, or `failed`, and continues when individual downloads fail.
- The reference exporter uses the File System Access API in the browser for HTML and Markdown export, which fits the user's requirement that folder selection stays interactive.

## Decisions or Implications

- A thin local backend plus browser export is enough for the first version.
- The app does not need the reference repo's full UI, local database layer, or advanced export matrix.
- Progress should be separated into sync, fetch, and export phases because those are distinct in the reference workflow and in the requested replacement UX.

## Constraints and Risks

- Full fidelity HTML-to-Markdown conversion in the reference repo relies on external libraries; a lower-dependency local version should optimize for article text quality first.
- WeChat sessions expire after a short window, so session persistence needs a simple expiry model.
- Some article types may still fail through the proxy and must be reported rather than blocking export.

## Sources Reviewed

- `wechat-article-exporter/README.md`
- `server/api/web/login/*.ts`
- `server/api/web/mp/*.ts`
- `components/modal/Login.vue`
- `components/global/SearchAccountDialog.vue`
- `pages/dashboard/account.vue`
- `utils/download/BaseDownloader.ts`
- `utils/download/Downloader.ts`
- `utils/download/Exporter.ts`
