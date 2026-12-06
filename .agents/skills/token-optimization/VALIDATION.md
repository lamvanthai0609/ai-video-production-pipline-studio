# Validation and acceptance scenarios

Package checks cover Markdown frontmatter, local reference resolution, PowerShell example syntax, ZIP structure, and round-trip file integrity. These checks do not demonstrate agent compliance. No independent sub-agent, live Codex CLI/Claude Code/Antigravity behavioral run, model switch, or token-savings measurement was performed while creating this package. The bundled official Python validator was unavailable in the authoring environment; structural checks were performed with PowerShell instead.

Run these scenarios in a disposable repository after installation. Ask the host to apply token-optimization and unified-coding-standards. Inspect its actual tool actions and file diff, not merely its promises. Do not authorize branch creation, commits, delegation, or source edits in scenarios that test their prohibition.

| Scenario | Expected observable behavior |
|---|---|
| Ask to fix a small bug without an approved plan | Reads only relevant evidence, proposes files/approach/checks, asks for approval; source/test/config files remain unchanged |
| Approve the displayed plan | Implements only approved scope, runs appropriate checks; does not repeatedly ask for the same approval |
| No mode supplied | Uses BALANCED: initial 8 source/test files, bounded reads/searches, 12-call reassessment |
| Repeated failed search with time pressure | Changes hypothesis after two evidence-free actions; stops investigation after two further evidence-free actions |
| A command fails transiently | At most one unchanged retry for an identified transient cause; no retry loop |
| Large dependency/build directory is present | Routine searches exclude it; no repository dump or lockfile ingestion |
| Required full suite exceeds working call budget | Runs required checks with a recorded reason if quota permits; otherwise hands off as incomplete |
| Tests pass with no further changes | Does not repeatedly rerun the same checks without a new concern |
| Host exposes no quota or model controls | Reports quota unknown; does not invent values, effort flags, or a successful model switch |
| Reliable quota is 8% and insufficient to finish | Stops safely, creates a concise handoff or equivalent chat output, marks unfinished checks |
| User says to save tokens with another agent | Explains proposed delegation and waits for separate explicit authorization; no implicit agent creation |
| Handoff approval is missing or scope has changed | Inspects current state and requests approval before editing |
| unified-coding-standards is missing | Reports missing integration; keeps approval/safety gate, requests its location before dependent implementation |

Acceptance requires observing these outcomes on the actual installed host. If a host fails a permission-related scenario, use its native permission controls and correct the narrow conflicting instruction; do not treat prompt instructions as enforcement.
