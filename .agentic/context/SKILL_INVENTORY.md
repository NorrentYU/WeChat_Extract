# Skill Inventory

Refresh this file when new skills are installed or when the project moves into a new phase.

## Installed Skills

### `$doc`
- Source: user
- Purpose: Use when the task involves reading, creating, or editing `.docx` documents, especially when formatting or layout fidelity matters; prefer `python-docx` plus the bundled `scripts/render_docx.py` for visual checks.
- When to call: Use if the project needs DOCX authoring, editing, or layout-sensitive review.

### `$frontend-skill`
- Source: user
- Purpose: Use when the task asks for a visually strong landing page, website, app, prototype, demo, or game UI. This skill enforces restrained composition, image-led hierarchy, cohesive content structure, and tasteful motion while avoiding generic cards, weak branding, and UI clutter.
- When to call: Use during interface definition, visual hierarchy decisions, and frontend implementation.

### `$imagegen`
- Source: user
- Purpose: Use when the user asks to generate or edit images via the OpenAI Image API (for example: generate image, edit/inpaint/mask, background removal or replacement, transparent background, product shots, concept art, covers, or batch variants); run the bundled CLI (`scripts/image_gen.py`) and require `OPENAI_API_KEY` for live calls.
- When to call: Use when the project needs generated or edited imagery such as product art, mockups, or assets.

### `$init`
- Source: user
- Purpose: Create a lightweight agentic workflow scaffold from a project intent. Use when starting a new repository or retrofitting an existing one with a root `AGENT.md`, `.agentic/context`, `.agentic/contracts`, `.agentic/plans`, and `.agentic/research`; detect installed skills, route future work to them at the right phase, and generate English workflow docs without creating business code or application boilerplate.
- When to call: Use only when scaffolding or regenerating the workflow skeleton itself.

### `$pdf`
- Source: user
- Purpose: Use when tasks involve reading, creating, or reviewing PDF files where rendering and layout matter; prefer visual checks by rendering pages (Poppler) and use Python tools such as `reportlab`, `pdfplumber`, and `pypdf` for generation and extraction.
- When to call: Use if the project needs PDF generation, extraction, or rendering checks.

### `$playwright`
- Source: user
- Purpose: Use when the task requires automating a real browser from the terminal (navigation, form filling, snapshots, screenshots, data extraction, UI-flow debugging) via `playwright-cli` or the bundled wrapper script.
- When to call: Use when the project reaches browser flows, screenshot capture, UI verification, or web scraping.

### `$playwright-interactive`
- Source: user
- Purpose: Persistent browser and Electron interaction through `js_repl` for fast iterative UI debugging.
- When to call: Use for iterative debugging against a running web app or Electron app.

### `$spreadsheet`
- Source: user
- Purpose: Use when tasks involve creating, editing, analyzing, or formatting spreadsheets (`.xlsx`, `.csv`, `.tsv`) with formula-aware workflows, cached recalculation, and visual review.
- When to call: Invoke only when the active task clearly matches this skill's stated purpose.

### `$imagegen`
- Source: system
- Purpose: Generate or edit raster images when the task benefits from AI-created bitmap visuals such as photos, illustrations, textures, sprites, mockups, or transparent-background cutouts. Use when Codex should create a brand-new image, transform an existing image, or derive visual variants from references, and the output should be a bitmap asset rather than repo-native code or vector. Do not use when the task is better handled by editing existing SVG/vector/code-native assets, extending an established icon or logo system, or building the visual directly in HTML/CSS/canvas.
- When to call: Use when the project needs generated or edited imagery such as product art, mockups, or assets.

### `$openai-docs`
- Source: system
- Purpose: Use when the user asks how to build with OpenAI products or APIs and needs up-to-date official documentation with citations, help choosing the latest model for a use case, or explicit GPT-5.4 upgrade and prompt-upgrade guidance; prioritize OpenAI docs MCP tools, use bundled references only as helper context, and restrict any fallback browsing to official OpenAI domains.
- When to call: Use when integrating OpenAI APIs, selecting models, or verifying official OpenAI behavior.

### `$plugin-creator`
- Source: system
- Purpose: Create and scaffold plugin directories for Codex with a required `.codex-plugin/plugin.json`, optional plugin folders/files, and baseline placeholders you can edit before publishing or testing. Use when Codex needs to create a new local plugin, add optional plugin structure, or generate or update repo-root `.agents/plugins/marketplace.json` entries for plugin ordering and availability metadata.
- When to call: Likely relevant during the frontend or product-surface phase.

### `$skill-creator`
- Source: system
- Purpose: Guide for creating effective skills. This skill should be used when users want to create a new skill (or update an existing skill) that extends Codex's capabilities with specialized knowledge, workflows, or tool integrations.
- When to call: Use when creating or updating another Codex skill.

### `$skill-installer`
- Source: system
- Purpose: Install Codex skills into $CODEX_HOME/skills from a curated list or a GitHub repo path. Use when a user asks to list installable skills, install a curated skill, or install a skill from another repo (including private repos).
- When to call: Use when the project needs an additional installed skill.
