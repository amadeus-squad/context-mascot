# CR-10 — `navigate.to` Accepts Protocol-Relative URLs

- **Finding ID:** CR-10
- **Severity:** Low
- **Priority:** P3 (cheap defense-in-depth)
- **Affected files:**
  - `mnemo/src/content.ts:8` (`navigate.to` validation)
  - Related: `mnemo/src/content.ts:7-13` (`actionSchema`)
  - Related: `mnemo/src/types.ts:41-42` (`MnemoAction` / adapter `run` contract)
- **Revision:** `f555e1b` (line numbers approximate)

## Concrete failure scenario

The schema only requires the destination to start with `/`:

```ts
z.object({ type: z.literal('navigate'), to: z.string().startsWith('/') })
```

A content action such as:

```json
{ "type": "navigate", "to": "//evil.example/landing" }
```

passes validation because the string starts with `/`. In a browser, `//evil.example/landing` is a **protocol-relative URL**: it resolves to `https://evil.example/landing` (or `http:` on an HTTP page) rather than a path on the current origin.

If the host adapter forwards it to `window.location.assign`, `location.href`, or a router that accepts absolute URLs, the user leaves the application for an attacker-controlled site. `/\evil.example` and `///evil.example` also pass the current check and can be normalized to a protocol-relative or absolute URL by the browser's URL parser.

## Technical explanation

- `startsWith('/')` is not sufficient to distinguish a same-origin absolute path from a network-path reference (`//host`).
- The action is validated when the content module loads (`content.ts:47-48`), so this is the only gate for bundled content.
- The adapter contract (`types.ts:41-42`) leaves navigation to the host; a host implementation that trusts `to` as a URL inherits the risk.
- The content is bundled and generally trusted, which limits likelihood. The issue is defense-in-depth: a content typo or a future content source should not be able to redirect off-site.

## User-facing impact

- Potential open redirect / phishing pivot if untrusted or mistaken content is loaded.
- Users could be navigated away from the application with no confirmation.
- Low likelihood today because content is static and authored in-repo, but the impact is high if the assumption changes.

## Recommended fix

Reject protocol-relative and backslash-normalized forms at validation time:

```ts
z.object({
  type: z.literal('navigate'),
  to: z.string().regex(/^\/(?![/\\])/, 'must be a same-origin absolute path'),
})
```

Additional hardening:

1. In the adapter/host, resolve with `new URL(to, window.location.origin)` and require `url.origin === window.location.origin`.
2. Prefer an allowlist of known routes, or construct navigation from structured route data rather than free-form strings.
3. Keep the validation error visible in content tests so a bad line fails at build/test time.

## Suggested regression tests

- Schema accepts `/map`, `/annee/2026`, and `/room?id=3`.
- Schema rejects `//evil.example`, `///evil.example`, `/\evil.example`, and `https://evil.example`.
- A content test asserts every `navigate` action in `LINES` targets a same-origin absolute path.
- If the host adds validation, test that a protocol-relative destination is refused rather than navigated.

## Dependencies and related findings

- No dependency on other findings.
- Related in spirit to CR-02 (input validation at the content boundary), but CR-10 is about navigation safety rather than DOM selector syntax.
- No equivalent in `docs/refactoring-review/`.
