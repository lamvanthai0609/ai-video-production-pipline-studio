---
name: unified-coding-standards
description: Enforce the user's backend/frontend architecture, React conventions, API access workflow, and AI agent approval and handoff rules when planning, creating, reviewing, or modifying code in new or existing repositories with Codex, Claude Code, or Antigravity.
---
# Unified coding standards

Apply these instructions for all coding tasks. Read `references/agent-rules.md` before any task, then read `references/backend.md` or `references/frontend.md` as relevant. Consult `references/examples.md` for implementation examples.

## Mandatory workflow
1. Inspect the relevant repository conventions and existing implementations, without changing code.
2. Explain your understanding, proposed files/approach, assumptions and questions. **Wait for explicit user approval before changing code.** Approval of a task is not blanket approval of unrelated refactors.
3. Reuse existing utilities, components, hooks, services, and patterns before adding new ones.
4. Implement the smallest approved change, without creating branches, committing, or adding dependencies without permission.
5. Verify the change with appropriate available checks, then report changes, tests, and limitations.
6. Follow handoff rules when work cannot be completed or remaining quota is under 10% and insufficient.

Project-specific conventions take precedence where a conflict would break an existing project; explain the conflict and request approval before deviating from these standards. Never silently rewrite legacy architecture.
