# Optional modes and host adaptation

Read only when the user selects a mode or asks about platform controls. BALANCED stays active unless the user explicitly changes it. All modes preserve the same approval gate, safety constraints, loop stopping rule, and mandatory verification.

| Mode | Distinct implementation/test files per task, initially | Source lines per read | Search result lines | Calls before reassessment | Reasoning preference |
|---|---:|---:|---:|---:|---|
| ECONOMY | 4 | 120 | 80 | 8 | Direct for mechanical work; moderate for ambiguity |
| BALANCED (default) | 8 | 200 | 150 | 12 | Moderate for ordinary coding |
| THOROUGH | 16 | 300 | 200 | 20 | Deeper only for identified complexity/risk |

A line limit bounds returned context, not the search domain. A single file may need multiple bounded reads. Keep evidence sufficient for the decision. At the reassessment limit, use the single justified expansion described in SKILL.md; after that, request a bounded new phase rather than silently resetting budgets. Required verification may exceed the call budget: record why and run it if quota permits, otherwise hand off as incomplete.

## Reasoning and model selection

Use the least costly already authorized capability adequate for correctness. A narrow rename generally needs less reasoning than concurrency, auth, data migration, or an uncertain regression. Do not sacrifice evidence or mandatory testing to satisfy a budget.

Model names, pricing, quotas, and effort controls vary by host/version/account. Verify available controls locally or in current official documentation before giving exact commands. Do not invent portable flags, model IDs, or fixed token-to-quota conversion rates. If a supported control is unavailable, adapt the workflow without claiming to change the underlying model/effort. Recommend a stronger model once when a concrete complexity/failure warrants it; preserve the user's model choice and ask before a cost-increasing change. No automatic settings edits.

## Cross-host behavior

| Host | Skill entry point | Adaptation |
|---|---|---|
| Codex CLI | Standard SKILL.md; explicit `$token-optimization` | Use host-supported read/search/exec tools; preserve approval restrictions |
| Claude Code | Standard SKILL.md; explicit `/token-optimization` | No `context: fork`, agent declaration, implicit delegation, or permission-bypass fields |
| Google Antigravity | Standard SKILL.md; name it in the request | Use available file/search/terminal tools; UI approval modes do not replace explicit approval of the code plan |

Do not copy commands between products blindly. A plain-language request naming this skill and BALANCED is a fallback when a host's invocation UI differs. Installing a skill does not guarantee activation in every task: verify discovery, and explicitly invoke it when required. It cannot enforce a security boundary; use the host's permission controls as well.

## Avoid false savings

- Fewer calls with huge output can cost more than several scoped reads.
- Re-running a full suite with no changes adds no confidence unless a specific intermittent issue is being investigated.
- Endless alternative plans are analysis loops; select a supported approach and expose the decision for approval.
- Required tests are never optional merely because quota is low; hand off with their status instead.
- Summarizing loses detail; preserve paths, symbols, errors, and approval scope so the next agent need not rediscover them.
