# Frontend conventions

Expected structure: `asset`, `page`, `section`, `component`, `lib` (`hook`, `service`, `interface`), `util`. Follow actual casing/pluralization in the repository; do not restructure existing projects without approval.

## Component structure
Create a directory per new component, with an entrypoint `index` containing the component, `style` for custom styling, and `common` for functions specific to that component, when needed. Use project-standard extensions (`.tsx`, `.ts`, `.jsx`, etc.). Import through the component directory entrypoint, not deep internal paths. Use named arrow exports:

```tsx
export const ComponentName = (props: ComponentNameProps) => {
  return <div />;
};
```

## Preferred component ordering
1. `useRef`
2. `useState`
3. external/custom hook calls (including query hooks)
4. derived variables via `useMemo` when warranted
5. functions via `useCallback` when warranted
6. `useEffect`
7. UI return

Adjust ordering when necessary for dependencies, readability, and React hook rules. Do not add memoization mechanically; hooks must remain unconditional and in consistent order.

## API calls
Before implementing a data-fetching hook, check whether TanStack/React Query `useQuery` is installed and used in the project. If not, look for existing custom hooks that provide equivalent functionality. If neither exists, **ask the user whether to create an equivalent hook** and wait for approval; do not install a dependency unasked. Prefer `useQuery` for GET/read requests when React Query exists. Follow existing query key, caching, error and service patterns. Use `useMutation` or the project's existing mutation pattern for write operations, not `useQuery` for writes.

## Styling
Put custom component styles in its `style` file and import them into the component. Use styled-components only if installed and consistent with the project. If Tailwind is used, prefer existing utility classes directly; create a separate style file only for genuine custom styles. Otherwise use the project's established CSS/CSS Modules/SCSS approach.

## Shared helpers
Place generic reusable functions in shared `util`/`common` directories and avoid hardcoded feature-specific behavior. Put functions used only by one component in its local `common` file. Prefer existing helpers before creating duplicates.
