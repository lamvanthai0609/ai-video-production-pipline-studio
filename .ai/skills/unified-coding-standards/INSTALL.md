# Installation

## Repository-wide
Copy the entire `unified-coding-standards` directory into `<repo>/.ai/skills/unified-coding-standards/`.
- Codex: copy `adapters/AGENTS.md` to `<repo>/AGENTS.md`; update its reference to `.ai/skills/unified-coding-standards/SKILL.md` if needed. Merge with existing AGENTS.md rather than overwriting.
- Claude Code: copy `adapters/CLAUDE.md` to `<repo>/CLAUDE.md`, merging with existing instructions. Optionally expose the skill in `.claude/skills/unified-coding-standards/` using a copy or symlink if supported.
- Antigravity: install/copy the skill into the workspace skills location supported by your version, and place `adapters/ANTIGRAVITY.md` into its workspace rules configuration. Verify discovery in the tool; exact locations may vary by version.

## Global
- Codex: add the same instruction pointer to your global Codex instructions (`~/.codex/AGENTS.md` where supported), with an absolute path to the shared installed skill. Confirm your installed Codex version loads it.
- Claude Code: add a pointer in `~/.claude/CLAUDE.md` to a globally stored copy, or install the skill in `~/.claude/skills/unified-coding-standards/` if supported.
- Antigravity: configure a global rule and global skill in the supported settings/skills directories of your installed version, referencing the shared skill. Verify actual discovery before relying on it.

## Priority
Keep one canonical copy per machine when possible, and use symlinks or pointers rather than divergent copies. Repository-specific instructions may add constraints, but do not silently override the approval gate or safety rules. If global and repo rules conflict, ask the user before proceeding.

## Smoke test
Ask each agent to describe how it would implement a new API and a React component. It must explain its understanding and wait for approval, respect folder conventions, and not commit or create branches.
