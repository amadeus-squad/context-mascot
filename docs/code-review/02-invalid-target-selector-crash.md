# CR-02 — Unvalidated `targetSelector` Can Crash Rendering

- **Finding ID:** CR-02
- **Severity:** Medium
- **Priority:** P2 (implement together with CR-08 and CR-11)
- **Affected files:**
  - `mnemo/src/content.ts:20` (`targetSelector: z.string().optional()`)
  - `mnemo/src/Mnemo.tsx:288-292` (target derivation, `targetExists` memo, `leanToward`)
  - `mnemo/src/ui/Highlight.tsx:16` (`document.querySelector` in the measurement loop)
  - `mnemo/src/ui/Highlight.tsx:40` (`document.querySelector` in `leanToward`)
- **Revision:** `f555e1b` (line numbers approximate)

## Concrete failure scenario

A content author writes a `point` line with a syntactically invalid CSS selector, for example:

```json
{ "id": "gate-hint", "trigger": "gate.hint", "state": "point", "targetSelector": "a[", "text": "…" }
```

`targetSelector` is validated only as an optional string, so the content passes Zod validation at module load. When the line is shown:

1. `Mnemo.tsx:288` sets `target = "a["` because the line state is `point`.
2. `Mnemo.tsx:289` runs `document.querySelector("a[")` inside a `useMemo` **during render**.
3. `querySelector` throws `DOMException: SyntaxError`.
4. The throw propagates out of render. `Mnemo` provides no error boundary; without a host-level boundary the React subtree (and typically the host page) unmounts.

The same selector is also queried in `Highlight.tsx:16` (inside the rAF loop) and `Highlight.tsx:40` (`leanToward`), so even a caught render path would continue to throw every frame.

## Technical explanation

- The schema (`content.ts:15-22`) constrains `targetSelector` to a non-empty string only when present; it does not validate CSS selector syntax.
- `document.querySelector` throws a `SyntaxError` DOMException for malformed selectors; it does not return `null` for invalid syntax.
- `targetExists` is evaluated in the render phase (`Mnemo.tsx:289`), so the exception occurs during rendering rather than inside an event handler or effect where it could be isolated.
- `Highlight` repeats the query in its animation loop and `leanToward` repeats it during render, multiplying the failure surface.
- Existing tests validate that every `point` line *has* a `targetSelector` (`content.test.ts:37-39`), but never that the selector parses.

## User-facing impact

- A single content typo can take down the entire host page rather than degrading gracefully.
- The failure occurs only when the affected line is displayed, which makes it harder to catch during content review.
- If the host has an error boundary, the mascot (or a larger UI region) disappears instead of the line falling back to `talk`.

## Recommended fix

1. Add one safe query helper and use it everywhere:

   ```ts
   function querySafe(selector: string | null): Element | null {
     if (!selector) return null;
     try {
       return document.querySelector(selector);
     } catch {
       return null; // invalid selector: treat as not found
     }
   }
   ```

2. Use `querySafe` in:
   - `Mnemo.tsx` target existence check,
   - `Highlight.tsx` measurement loop,
   - `Highlight.tsx` `leanToward`.
3. Keep the existing `point → talk` fallback when the target is not found. An invalid selector should behave exactly like a missing target.
4. Optionally validate selectors at content-test time (jsdom provides `document.querySelector`) or constrain the schema to a safe character subset.
5. Consider adding an error boundary around the overlay in the host integration documentation, but the module should not rely on it.

## Suggested regression tests

- Content test: every `targetSelector` in `LINES` parses without throwing in jsdom.
- Component test: render a `point` line with an invalid selector (`a[`, `#1`) and assert:
  - rendering does not throw,
  - the pose falls back to `talk`,
  - no highlight is rendered.
- Unit test for the safe query helper: valid selector returns the element; invalid selector returns `null`.
- Test `leanToward` with an invalid selector returns `0` instead of throwing.

## Dependencies and related findings

- **CR-08** — `Highlight` also queries the selector every frame; the safe helper should be applied there at the same time.
- **CR-11** — Target existence is memoized on the selector only; fixing CR-02 is a good moment to also make existence re-checkable.
- **Overlap:** `docs/refactoring-review/04-dom-measurement-during-render.md` (CC-04) covers render-phase DOM measurement and purity. CR-02 is the concrete crash from invalid input.
