# Handoff at a safe boundary

Write a concise Markdown file under `.ai/handoffs/`, or a user-approved path, with a unique timestamped task name. Creating this task-status document does not authorize source/config edits. Follow repository rules governing documentation writes. If writing is forbidden or unavailable, provide the handoff in chat and explain why. Never include credentials, private chain-of-thought, giant logs, or speculative quota numbers.

Complete the sections below with actual evidence. Use `unknown`, `not run`, or `not approved` where appropriate; do not fill gaps with guesses.

## Handoff content

- **Task and acceptance criteria:** User request and observable definition of done.
- **Mode and budget:** Active mode, files/calls used, any expansion, and why work stopped. Quota/context value with source and timestamp, or unknown. Do not repeatedly query status.
- **Approval:** Exact approved plan/scope, user confirmation reference, remaining approval gates. If approval evidence is missing or ambiguous, the next agent must ask before editing code.
- **Workspace:** Repository path, current branch observed without switching, existing user changes, work in progress, and any still-running command/session. No branch creation, stash, reset, or commit to prepare transfer.
- **Files and evidence:** Changed files with purpose; important path/symbol/line references and the minimal error excerpts. Distinguish user changes from agent changes.
- **Completed and pending:** What works, what is incomplete, decisions already made, blockers, unanswered questions.
- **Verification:** Exact commands, working directories, exit codes/results, and relevant failures. Mark each unrun/blocked/interrupted required check and why. Do not label missing checks as passed.
- **Next steps:** Ordered, precise commands/actions with prerequisites. Label commands that modify code or require separate authorization. Preserve shell and path conventions.
- **Resume rule:** Recheck current workspace/diff and applicable instructions; reuse the approved plan only if its evidence is explicit and the scope still matches. Do not re-read the entire codebase. No new branch/commit/sub-agent without separate authorization.

After delivering the file/link or chat handoff, stop new implementation. A transfer does not itself resume work or grant permissions to the next agent.
