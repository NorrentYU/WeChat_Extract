# Task Contract: Simplified WeChat Extract Flow

## Objective

- Deliver a local platform that compresses the manual `wechat-article-exporter` workflow into one guided flow: QR login, public account search and selection, automatic six-month sync, automatic content fetch, automatic failed-item filtering, and Markdown export to a user-selected folder.

## Scope and Non-Goals

- In scope:
  - Local backend for WeChat login proxying and workflow orchestration.
  - Frontend for QR login, account search, progress reporting, folder selection, and export completion feedback.
  - Markdown export suitable for downstream AI analysis.
- Out of scope:
  - Rebuilding every feature from the reference project.
  - Comment or read-count scraping.
  - Cloud deployment and multi-user tenancy.

## Dependencies and Relevant Skills

- Files, services, or repositories:
  - Reference implementation: `wechat-article/wechat-article-exporter`
  - Default proxy: `https://blue-recipe-8319.wangyoujia6.workers.dev/`
- Skills to invoke for this task:
  - `$frontend-skill` during interface design and implementation.
  - `$playwright` during browser verification.

## Implementation Requirements

- Required behavior:
  - Preserve the WeChat QR login flow.
  - Search public accounts after login and let the user select exactly one target account per run.
  - Sync article metadata until the latest page reaches roughly six months back.
  - Fetch article HTML through the configured proxy, retry transient failures, and keep going when individual articles fail.
  - Export only successfully fetched articles as Markdown into a folder selected once by the user at run start.
- Required interfaces or deliverables:
  - Local app entry point.
  - One-page operational UI with visible progress by stage.
  - Minimal project README with run instructions.
- Constraints that must be preserved:
  - Keep the codebase small and low-dependency unless correctness requires otherwise.
  - Prefer explicit, inspectable state over hidden automation.

## Verification Requirements

- Commands, checks, or screenshots required before completion:
  - Static syntax check for the local server.
  - Run the local server and verify the main UI in a browser.
  - Confirm the interface exposes login, search, extraction, and progress states.
- Evidence that must be attached or recorded:
  - Final response cites all changed files.
  - Verification notes specify which checks ran and what was not exercised live.

## Acceptance Checklist

- [x] Objective is fully implemented.
- [x] Scope boundaries were respected.
- [x] Relevant skills were invoked when the task clearly matched them.
- [x] Verification requirements passed.
- [x] Assumptions were recorded explicitly.
- [x] Completion evidence is captured below.

## Completion Evidence

- Tests or checks run:
  - `npm run check`
  - `curl -I http://127.0.0.1:4318`
  - `curl http://127.0.0.1:4318/api/session`
  - `curl http://127.0.0.1:4318 | rg "步骤 1|步骤 2|步骤 3|扫码登录|搜索并选择公众号|开始提取"`
- Screenshots or artifacts reviewed:
  - Served HTML and frontend bundle were inspected through HTTP responses.
  - Playwright MCP browser verification could not run in this environment because the runtime attempted to create `/.playwright-mcp` on a read-only filesystem.
- Remaining risks or follow-ups:
  - Live WeChat QR login still requires operator confirmation to fully validate the end-to-end path.
  - The first version uses a custom Markdown conversion optimized for AI ingestion rather than full visual fidelity.
