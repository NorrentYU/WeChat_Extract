# Project Intent

## Goal

- Build a local-first platform that lets editors log in to a personal WeChat account by QR code, search and select a target public account, sync the latest six months of articles, fetch article content, ignore failed fetches automatically, and export successful articles as Markdown into a user-chosen folder.

## Audience

- Editorial staff at a financial media company who need a one-stop workflow before downstream AI analysis of writing style and topic knowledge.

## Scope

- Provide the repository-level agentic workflow scaffold.
- Deliver a simplified operational UI for login, account search, six-month sync, content fetch, and Markdown export.
- Reuse the reference project's protocol and flow concepts where they reduce implementation risk.

## Constraints

- The user wants a guided single-flow interface instead of the original multi-tab workflow.
- The export folder must still be selected interactively by the user.
- The default proxy node must be `https://blue-recipe-8319.wangyoujia6.workers.dev/`.
- Partial fetch failures must not block export of successfully fetched articles.

## Stack Hints

- Favor a local web application with a browser frontend and a lightweight local backend.
- Keep dependencies low unless the reference implementation proves a library is necessary for correctness.
- Prefer a Chromium-compatible export flow because directory selection depends on the File System Access API.

## Open Questions

- Whether persistent job history is needed beyond the current runtime.
- Whether paid or credential-gated article content needs special handling in a later phase.
- Whether export should eventually include richer metadata beyond article body Markdown.

## Success Signals

- A user can finish login, target account selection, sync, content fetch, and Markdown export from one page.
- Progress remains visible throughout sync, fetch, and export.
- Failed fetches are skipped automatically and reported clearly.
- The app runs locally with the configured default proxy.

## Explicit Assumptions

- A local desktop-friendly browser flow is acceptable for this task.
- The reference repository is used as an implementation reference, not as a runtime dependency.
- Markdown output optimized for downstream AI analysis is more important than pixel-perfect HTML fidelity.

## Repo Signals

- The repository started as an empty workspace and now contains the agentic workflow scaffold.
- The implementation should stay compact enough that future agents can load the whole project context quickly.
