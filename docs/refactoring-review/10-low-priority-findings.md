# CC-10 — Low-Priority Findings

- **Finding ID:** CC-10 (bundle of four minor findings)
- **Severity:** Low
- **Priority:** P4 (polish as capacity allows)
- **Affected files:** several, listed per item below

These items do not affect correctness today but are worth noting for consistency and future
maintainability. They are grouped here because individually they are not high signal.

---

## CC-10.1 — Adapter cleanup returns a boolean

- **Location:** `mnemo/src/adapter.ts` (lines 17–20)
- **Current problem:** `subscribe` returns `() => listeners.delete(l)`. `Set.delete` returns a
  `boolean`, while the declared contract is `() => void`.
- **Principle:** interface consistency / clear intent.
- **Why it matters:** it is assignable under TypeScript's `void`-return rule, but it implies the
  cleanup result is meaningful when it is not. A caller could accidentally rely on it.
- **Recommended solution:** wrap the body so the cleanup returns nothing:

  ```ts
  subscribe: (l) => {
    listeners.add(l);
    return () => { listeners.delete(l); };
  },
  ```

- **Potential risks:** none of substance; behavior is identical.
- **Suggested tests:** add a test that unsubscribing stops notifications and that the cleanup's
  return value is `undefined`.

---

## CC-10.2 — Magic layout numbers in the rig

- **Location:** `mnemo/src/rig/Rig.tsx` (e.g. lines 33–38, 136, 187–190, 203, 208–216, 222),
  `mnemo/src/rig/Parts.tsx` (mouth hex colors, lines 35–49)
- **Current problem:** layout offsets and sizes (`190`, `300`, `40`, `205`, `70`, `150`, `400`, `18`)
  are inline, and mouth colors (`#3b2a36`, `#2b1823`, `#e58c9e`) duplicate palette values.
- **Principle:** intention-revealing names; single source of truth for design tokens.
- **Why it matters:** tuning the rig requires reading arithmetic expressions; colors can drift from
  the CSS/art palette.
- **Recommended solution:** extract named constants (for example `HALO_SCALE`, `DUST_SIZE`,
  `ZZZ_AT`, `BODY_PIVOT`) and reference theme colors (CSS variables or a shared palette module)
  instead of raw hex values. Keep the constants colocated in `presets.ts` or a small `layout.ts`.
- **Potential risks:** visual regressions if values are transcribed incorrectly; verify against the
  recorded playground tour (`docs/media/playground-tour.mp4`) and the visual tests.
- **Suggested tests:** visual-regression screenshots if available; otherwise assert computed styles
  for representative poses and spot-check the playground.

---

## CC-10.3 — Duplicated placeholder parsing

- **Location:** `mnemo/src/content.ts` (`isStatic` line 53, `fill` line 68)
- **Current problem:** the placeholder syntax is encoded twice: `isStatic` uses `/\{\w+\}/`, while
  `fill` uses `/\{(\w+)\}/g` to substitute. The two regexes must stay in sync.
- **Principle:** DRY / single source of truth for a parsing format.
- **Why it matters:** a change to placeholder syntax (for example allowing dots) could update one
  regex and not the other, so `isStatic` and `fill` would disagree.
- **Recommended solution:** define one placeholder regex (or parse helper) at module scope and use it
  for both detection and substitution.
- **Potential risks:** a global (`/g`) regex is stateful due to `lastIndex`; either create it fresh
  per call or use separate non-global/global literals carefully.
- **Suggested tests:** extend `content.test.ts` with a line containing multiple placeholders and
  assert `isStatic` is false and `fill` replaces all occurrences.

---

## CC-10.4 — Duplicated content-count guard

- **Location:** `mnemo/src/content.ts` (`linesSchema.min(40).max(60)`, line 25),
  `mnemo/tests/content.test.ts` (lines 7–11)
- **Current problem:** the allowed number of lines (40–60) is asserted both at runtime schema
  validation and in the test.
- **Principle:** single source of truth / avoid duplicated constraints.
- **Why it matters:** the two can disagree; a future change to the content budget requires updating
  both, and a mismatch produces confusing failures.
- **Recommended solution:** export the bounds (for example `MIN_LINES`/`MAX_LINES`) and reference
  them from both the schema and the test, or keep the strict schema and have the test assert against
  the exported constants.
- **Potential risks:** lowering/raising the bound still requires a deliberate content change; keep
  the schema authoritative.
- **Suggested tests:** keep the existing count test but source the numbers from the exported
  constants so it cannot drift.

---

## Consolidated priority

All four are P4. Address them opportunistically after CC-01 through CC-09, ideally alongside a
related change (for example CC-10.3 while touching placeholder handling, or CC-10.4 while editing
content validation).
