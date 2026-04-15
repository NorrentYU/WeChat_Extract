# WeChat Extract Workflow

Local single-flow WeChat article extraction tool for editors.

## What It Does

- QR login to a personal WeChat public account session
- Search and select a target public account
- Sync roughly the latest six months of article metadata
- Fetch article content through the configured proxy
- Skip failed articles automatically
- Export successful articles as Markdown into a folder selected once in the browser

## Run

```bash
npm run start
```

Open [http://127.0.0.1:4318](http://127.0.0.1:4318).

For auto-reload during development:

```bash
npm run dev
```

## Notes

- Use a Chromium-based browser because the export step depends on the File System Access API.
- Runtime session state and staged article HTML are written under `.runtime/`.
- The default proxy node is prefilled as `https://blue-recipe-8319.wangyoujia6.workers.dev/`.
