# Implementation Plan: Simplified WeChat Extract Flow

## Task Summary

- Build a compact local application that turns the reference project's manual multi-tab workflow into a single guided extraction surface.

## Relevant Context

- The repo started empty, so the architecture can optimize for low dependency count and fast agent comprehension.
- The reference project already proved the login, search, sync, download, and export protocol details.
- Folder export must happen in the browser because the user chooses the destination interactively.

## Approach

- Implement a lightweight Node server with built-in modules only.
- Port the essential WeChat proxy behaviors from the reference project:
  - `startlogin` + QR image + scan polling + `bizlogin`
  - `searchbiz`
  - `appmsgpublish`
- Run sync and fetch as a server-side job with in-memory progress and on-disk raw HTML staging.
- Use a browser-only export step with the File System Access API to convert staged HTML into Markdown and write files locally after the job reaches export-ready state.

## Ordered Steps

1. Clean up the generated workflow docs and capture the concrete task contract and research note.
2. Implement the local HTTP server, session persistence, WeChat proxy helpers, and workflow job runner.
3. Implement the frontend UI for login, account search, extraction control, and progress reporting.
4. Add README instructions and ignore runtime state.
5. Run syntax and browser verification, then record remaining risks.

## Validation Plan

- Run `node --check server.mjs`.
- Start the app locally and load it in a browser.
- Verify the UI renders the login area, search area, and extraction progress area without layout issues.

## Assumptions and Open Risks

- The default proxy node stays compatible with the reference project's request contract.
- A custom Markdown conversion tuned for AI analysis is acceptable for the first version.
- Live WeChat login cannot be fully verified without an operator scanning the QR code.
