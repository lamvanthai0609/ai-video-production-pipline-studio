# Backend conventions

Expected architecture: `index`, `model`, `control`, `service`, `router`, `common`. Respect existing naming conventions when editing a project; clarify deviations before changing architecture.

- `index`: application/module entrypoint and wiring.
- `model`: schemas, persistence models and data structures.
- `router`: define routes, route middleware and connect to controllers.
- `control`: receive requests, extract/normalize input, call service, format HTTP responses; avoid business logic.
- `service`: business logic, domain validation, orchestration and data operations.
- `common`: genuinely reusable helpers without feature-specific hardcoding.

When creating an API: inspect analogous APIs, create or update router, controller, service and model only as needed; wire through index as appropriate. Controllers and services should use `try/catch` at meaningful error boundaries. In services, preserve original causes/stacks and propagate typed/domain errors rather than swallowing them. Controllers map validation/domain errors to appropriate HTTP status codes and unexpected errors to safe server responses; do not leak sensitive internals. Avoid duplicate logging or error wrapping. Prefer existing centralized error handlers when present and explain any architectural conflict. Validate domain rules in service, with request shape validation at boundaries where existing conventions support it. Never trust input merely because it was validated in the UI.
