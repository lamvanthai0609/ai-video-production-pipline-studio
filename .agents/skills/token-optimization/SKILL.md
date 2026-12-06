---
name: token-optimization
description: Use when coding tasks in Codex CLI, Google Antigravity, or Claude Code need bounded code reading, context use, reasoning, tool calls, test execution, or quota-aware handoff, especially alongside unified-coding-standards.
---

# Token optimization

Default mode: **BALANCED**. Optimize total task cost while preserving correctness, user control, and required verification. These are agent instructions, not runtime-enforced token limits or a promise of savings. Apply to the active coding task; do not expand its scope.

## Authority and approval

- Follow host policies and explicit user instructions. Optimization never bypasses repository requirements, security checks, or mandatory tests.
- For coding, locate `unified-coding-standards` in the active skill catalog or the repository's `.ai/skills/unified-coding-standards/`. Read its `SKILL.md`, then `references/agent-rules.md`, then only the applicable backend/frontend references. Read examples only for a concrete implementation question. Do not search the entire disk for it.
- If that skill is unavailable, state this once, keep this skill's approval/safety rules, and request its location before implementation that depends on its architecture rules. Read-only inspection may continue.
- Before modifying code, present requirements, proposed approach, affected files, risks, and verification; **wait for explicit approval of that plan**. A request to fix/build something is not plan approval. A clearly approved plan in the current conversation or handoff remains valid within its scope. Ask again for a material scope change. Do not edit source, tests, dependencies, configuration, or run formatters/autofix before approval.
- Never automatically create/switch branches, create worktrees, commit/push, or launch sub-agents. Each requires a separate explicit user request/authorization; general implementation approval is insufficient. Do not invoke a helper workflow that does these implicitly.

## BALANCED working budget

Use a short internal ledger: objective, approval scope, paths/symbols inspected, evidence, unresolved question, next action, tool-call count. Do not print or persist it on every turn.

For each task, start with at most **8 implementation/test files**, **200 source lines per read**, **150 result lines per search**, and **12 tool calls before reassessment**. Count actual underlying calls, not orchestration wrappers; batching does not reset the budget. Mandatory instruction files are outside the source-file count, but load them once and selectively. These are working limits, not a reason to omit required instructions.

At a limit, summarize evidence and narrow the next question. One justified expansion, up to twice the initial file/call budget, is allowed within approved scope; record the reason briefly. If still insufficient, propose a bounded next phase and obtain approval or hand off. Do not silently reset counters or switch modes. Read [advanced.md](references/advanced.md) only for alternate modes or a capability/configuration question.

## Read and act with purpose

1. Identify the target path/symbol from the request. Search filenames first, then scoped symbols (`rg --files <scope>`, `rg -n -m 20 <symbol> <scope>`), then read relevant ranges and direct callers/tests. If location is unknown, use one bounded repository filename discovery. Expand one dependency hop only when evidence requires it.
2. Exclude dependency folders, build output, caches, generated/minified files, lockfile bodies, binaries, and unrelated history from routine reading. Inspect a specific excluded artifact only to answer a demonstrated task question. Never dump the repository or read secrets for context.
3. Reuse evidence already in context. Re-read only changed ranges, truncated evidence, or facts that need freshness. Keep a compact path/symbol summary; do not repeatedly paste files, logs, plans, or instructions.
4. Every tool call must answer an unresolved question, apply an approved change, or verify an outcome. Batch independent scoped reads; keep dependent actions sequential. Retain exit codes, failing assertions, and relevant log excerpts. Truncation is incomplete evidence, not a clean result.
5. After **2 consecutive actions with no new evidence**, change hypothesis or method once. If **2 further actions** add no evidence, stop that investigation and report the blocker or hand off. Do not repeat an unchanged failed command. One retry is permitted for an identified transient failure; otherwise change the cause/approach first. A new turn, wrapper, or rephrased query does not reset this rule.
6. Use moderate reasoning for ordinary coding and direct reasoning for mechanical work. Escalate only for a concrete ambiguity, failure, or high-impact decision. Use an already authorized capable model; model/effort changes require supported host controls. Never claim a switch that did not happen or silently alter settings. Do not spawn another model to save tokens.
7. After approval, make the smallest change. Run the narrowest meaningful existing tests, then relevant type/lint/build checks and all repository-required checks. Broaden for shared interfaces, integration risk, or unresolved failures. Repeat only after changes or a specific unresolved concern. Never replace required tests with a cheaper proxy; label unrun, interrupted, or blocked checks accurately.

## Stop and transfer

Use reliable quota/context indicators only; if unavailable say **unknown**, never invent percentages or infer quota from response length. At a reliable remaining quota below **10%**, hand off if insufficient to finish safely. Also hand off when context is near its limit, throttling prevents progress, the investigation limit is reached, or the user requests transfer. Do not loop on quota/status polling or automatically buy capacity/change accounts.

Reserve room for verification and transfer. Use [handoff.md](references/handoff.md) when a trigger occurs. Stop new implementation at a safe boundary; do not roll back user changes or leave commands running without reporting their state. Final report: changed files, outcome, checks/results, limitations, next decision. Match the user's language.
