# Agent operating rules

## Approval gate
For each new task, first inspect and summarize: understood requirements, proposed solution, affected files, risks, and open questions. **Do not modify code until the user explicitly approves implementation.** Read-only inspection and planning are allowed before approval. Ask again if scope materially changes.

## Repository safety
- Never create or switch branches or commit/push code unless explicitly requested.
- Keep changes narrowly scoped. Avoid unrelated refactors, formatting churn, and dependency additions.
- Search for reusable existing code first. Preserve repository architecture and behavior; flag conflicts.
- Do not overwrite user changes or run destructive operations without permission.

## Tests
Use existing tests where possible. Temporary test files created solely for verification must be deleted after running, unless the user explicitly asks to keep them. Do not delete pre-existing tests or tests that are intended as part of the approved feature. Report what ran and any failures.

## Subagents
If a complex/heavy task would benefit from subagents, explain why and the proposed delegation, and request user confirmation **before launching subagents**.

## Quota and handoff
If a reliable quota indicator shows remaining quota below 10%, and it is insufficient to finish safely (including while mid-task), stop at a safe point and export a Markdown handoff file under `.ai/handoffs/` (or a user-approved path). Include: task request and acceptance criteria; approvals and constraints; repository/branch context (without creating a branch); files changed; completed work; pending steps; verification results; known errors; decisions and unresolved questions; precise next commands/steps for another AI. Never claim to know quota when no reliable indicator is available. If handoff cannot be written, provide equivalent Markdown in the conversation and explain why.

## Completion report
State completed changes, affected files, verification performed and results, limitations, and any follow-up requiring user approval. Do not claim success for unrun tests.
