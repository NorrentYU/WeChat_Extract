# AGENT.md for WeChat_Extract

This file routes future agents through the project workflow. It is intentionally short. Pull in only the context required for the current contract.

## Start Every Task

1. Inspect the current repository state before making decisions.
2. Read `.agentic/context/PROJECT_INTENT.md`.
3. Read `.agentic/context/SKILL_INVENTORY.md`.
4. Find the active task contract, or create one from `.agentic/contracts/TASK_CONTRACT.template.md` before implementation.
5. Read the implementation plan if the task is large or already planned.

## Working Rules

- Keep context tight. Do not load unrelated history or large background dumps.
- Separate research from implementation. If the implementation is undecided, research first and then implement with a narrower context.
- Record assumptions explicitly in the plan, the contract, or the project intent. Do not hide them.
- Re-read the plan and the relevant files after compaction, interruption, or long gaps.
- Prefer fresh task sessions over carrying unrelated contracts in the same session.

## Skill Routing

- Re-check `.agentic/context/SKILL_INVENTORY.md` at phase transitions.
- Do this especially before research, frontend design, browser automation, image generation, PDF or DOCX work, or OpenAI API integration.
- Invoke a skill conservatively: use it when the current task clearly matches its purpose, not just because it exists.
- If new skills are installed later, refresh the inventory before starting the next major task.

## Task Completion

- A task is not complete until its contract verification requirements are satisfied.
- Keep the acceptance checklist inside the task contract itself.
- Do not stop at stubs, placeholders, or unverified first attempts.
- Capture completion evidence in the contract before closing the task.
