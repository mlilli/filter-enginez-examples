# Security Policy

## Supported versions

Nothing in this repository is published: every package is private, and the apps are demonstrations of the engine. There
are no release lines here, so only `main` is supported.

The published code is the engine, in [`filter-enginez`](https://github.com/mlilli/filter-enginez). Its
[security policy](https://github.com/mlilli/filter-enginez/blob/main/SECURITY.md) covers the `@filter-enginez/*`
packages and their supported versions.

## Reporting a vulnerability

**Please do not open a public GitHub issue for security problems.**

Report privately instead:

- **If the problem is in an engine package** — even if you found it through one of these apps — report it against the
  engine: <https://github.com/mlilli/filter-enginez/security/advisories/new>.
- **If it is confined to this repository** — use the "Report a vulnerability" button under this repository's
  **Security** tab, or <https://github.com/mlilli/filter-enginez-examples/security/advisories/new>.
- **Email** — [security@filterenginez.com](mailto:security@filterenginez.com), or the author address in
  [`README.md`](./README.md) if that alias does not answer.

If you are not sure which repository the bug lives in, report it to either one and I will take it from there. Please
include the app or package, the commit, the browser or runtime, a minimal reproduction or proof of concept, and the
impact you believe it has.

## What to expect

This is a solo-maintained project, so there is no guaranteed response time, but security reports come first. You can
expect an acknowledgment, a good-faith assessment of severity, a fix once the problem is confirmed, and credit in the
advisory if you would like it (or anonymity if you prefer).

## Scope

The apps, the shared UI packages, and the `examples-server` demo endpoint are demonstrations, not a shipped product.
Problems confined to them are handled as ordinary bugs unless they reveal a defect in an engine package — then report
them privately against the engine, as above.

## Dependency release age

A dependency version is installed here only once it is 7 days old. `minimumReleaseAge: 10080` in
[`pnpm-workspace.yaml`](./pnpm-workspace.yaml) makes pnpm refuse a younger version, both when it resolves one
(`pnpm add`, `pnpm update`) and when it verifies an existing lockfile (`--frozen-lockfile` included). Dependabot's
GitHub Actions updates wait the same 7 days (`cooldown.default-days` in
[`.github/dependabot.yml`](./.github/dependabot.yml)); `tests/tooling/releaseAgeCooldown.test.ts` keeps that cooldown at
least as long as the quarantine. npm dependencies here are updated by hand, because Dependabot cannot resolve the engine
tarballs this workspace installs.

When the fix for an advisory is younger than 7 days, the quarantine refuses it: asking for the exact version fails with
`ERR_PNPM_NO_MATURE_MATCHING_VERSION`, and a range resolves to the newest version that is old enough, which predates the
fix. To take the fix without waiting:

1. Exempt the exact patched version in `pnpm-workspace.yaml`, with a comment naming the advisory:

   ```yaml
   minimumReleaseAgeExclude:
     # GHSA-xxxx-xxxx-xxxx: fixed in 1.2.3
     - 'some-package@1.2.3'
   ```

   List one version, or a union of exact versions (`'some-package@1.2.3 || 1.2.4'`) when the fix needs two. pnpm rejects
   a range, and a bare package name would exempt every later release of the package too.

2. Install the patched version: `pnpm update some-package` for a direct dependency, or an `overrides` floor in
   `pnpm-workspace.yaml` for a transitive one. Commit the lockfile together with the exemption.
3. Delete the entry once the lockfile has moved past that version, or once the version is more than 7 days old, then run
   `pnpm install --frozen-lockfile`: it passes only if nothing in the lockfile still needs the exemption.

## Accepted advisories

A small set of advisories are deliberately suppressed from `pnpm audit` via `auditConfig.ignoreGhsas` in
[`pnpm-workspace.yaml`](./pnpm-workspace.yaml). Each sits on a development or build-tooling path or in a framework
feature the apps do not use, and nothing in this repository is published. Last reviewed 2026-12-04.

Suppressing an advisory hides it, including a high one, so each acceptance has a machine-checkable premise, and
something fails when that premise expires. Where an entry below says **no fix exists**, the latest published version of
the package is the vulnerable one: there is nothing to upgrade to, and an `overrides` pin cannot invent a release.

```bash
node scripts/recheck-accepted-advisories.mjs   # exits non-zero the day any premise below stops holding
```

Run it whenever `pnpm audit`'s counts change. [`.github/workflows/audit.yml`](./.github/workflows/audit.yml) also runs
it, after `pnpm audit`, every Monday, so a new advisory or an expired premise fails a run without anyone asking.
`tests/tooling/acceptedAdvisoryParity.test.ts` keeps all three records — the suppression list, this table, and that
script's preconditions — naming the same set, so an acceptance cannot exist without a stated premise. It also asserts
the two premises that need no network: that `.markdownlint-cli2.yaml` still enables no math extension, which is what
makes the KaTeX advisory unreachable here, and that `examples-sveltekit` uses neither `use:enhance` nor `setHeaders`,
which is what makes the two SvelteKit advisories unreachable, and that it uses no remote functions, the feature of the
other two. The four `@sveltejs/kit` advisories concern `examples-sveltekit` alone, on SvelteKit 2: `examples-sveltekit3`
runs SvelteKit 3.4, which includes the fix for each. Each is patched only on SvelteKit 3, so the recheck also asks the
registry whether the newest SvelteKit 2 release past the quarantine is still in the advisory's range, and fails the day
it is not.

| Advisory                                                                 | Package                    | Path                                                                                                                      | Why it is accepted                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [GHSA-238p-pmpm-9mq7](https://github.com/advisories/GHSA-238p-pmpm-9mq7) | `katex` (low)              | `markdownlint-cli2 > markdownlint > micromark-extension-math` (dev)                                                       | **The vulnerable code never executes.** `.markdownlint-cli2.yaml` enables no math extension, so KaTeX renders nothing. Patched only in `>=0.18.2` against a resolved `0.16.47`, and in 0.x semver a minor bump is a breaking one — so an override would force a breaking change on a transitive dependency to fix a path that does not run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | `minimatch` (moderate)     | dev paths via `eslint-plugin-jsx-a11y-x`; `@vue/test-utils > js-beautify` (its command-line tool only) via `editorconfig` | **No installable fix yet, and nothing here reaches the vulnerable code.** Patched only in `>=11.0.1` against a resolved `10.2.6`. eslint, `@eslint/config-array`, `@typescript-eslint/typescript-estree` and `glob` (moved to 14 by an `overrides` pin) are on minimatch 11; `eslint-plugin-jsx-a11y-x` has no release on 11, and `editorconfig` moves only when `js-beautify` allows editorconfig 4. The pattern amplification runs only at `optimizationLevel` 2 or higher, and both remaining callers use the default, 1. `editorconfig` is reached only through `js-beautify`'s command-line tool, which nothing here runs (`@vue/test-utils` loads its library, which does not load it). Every pattern comes from a committed config file. The weekly recheck fails once any dependent has a release on minimatch 11 past the quarantine, or another package starts depending on it. |
| [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | `minimatch` (moderate)     | dev paths via `eslint-plugin-jsx-a11y-x`; `@vue/test-utils > js-beautify` (its command-line tool only) via `editorconfig` | **No installable fix yet, and nothing here reaches the vulnerable code.** `minimatch.escape()` can return a pattern that matches more or less than the literal it was given. Patched only in `>=11.0.8` against a resolved `10.2.6`, for the same two dependents as GHSA-g3hv-75wg-m249. `eslint-plugin-jsx-a11y-x` 0.2.0 calls only `minimatch(name, pattern)`, never `escape`. `editorconfig` 3.0.2 calls `escape` on a path prefix, but is reached only through `js-beautify`'s command-line tool, which nothing here runs. The weekly recheck fails once either resolves another version, `editorconfig` gains another parent, any dependent has a release on minimatch 11 past the quarantine, or another package starts depending on minimatch 10.                                                                                                                                  |
| [GHSA-pfhg-q3qv-9q6r](https://github.com/advisories/GHSA-pfhg-q3qv-9q6r) | `@sveltejs/kit` (low)      | `examples-sveltekit`                                                                                                      | **The vulnerable feature is never used.** An open redirect through `use:enhance` form actions on routes that accept paths starting with `//`. Patched only in kit 3.0.0, a major, against `2.70.4`. `examples-sveltekit` has no `use:enhance` form, which `acceptedAdvisoryParity.test.ts` asserts. The weekly recheck fails once a kit 2 release outside the advisory's range is past the quarantine. Re-review when the app moves to kit 3.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [GHSA-27mw-82g8-phjj](https://github.com/advisories/GHSA-27mw-82g8-phjj) | `@sveltejs/kit` (low)      | `examples-sveltekit`                                                                                                      | **The vulnerable feature is never used.** An XSS through a `cache-control` value passed to `setHeaders` on a prerendered page. Patched only in kit 3.0.0, a major, against `2.70.4`. `examples-sveltekit` never calls `setHeaders`, which `acceptedAdvisoryParity.test.ts` asserts. The weekly recheck fails once a kit 2 release outside the advisory's range is past the quarantine. Re-review when the app moves to kit 3.                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [GHSA-3r8g-jcqq-3p5j](https://github.com/advisories/GHSA-3r8g-jcqq-3p5j) | `@sveltejs/kit` (high)     | `examples-sveltekit`                                                                                                      | **The vulnerable feature is never used.** A denial of service while parsing the data of a remote `form` function. Patched only in kit 3.1.1, a major, against `2.70.4`. `examples-sveltekit` has no remote functions (no `remoteFunctions` flag, no `*.remote.ts` module, no `$app/server` import), which `acceptedAdvisoryParity.test.ts` asserts. The weekly recheck fails once a kit 2 release outside the advisory's range is past the quarantine. Re-review when the app moves to kit 3.                                                                                                                                                                                                                                                                                                                                                                                             |
| [GHSA-6cf5-gc4q-fm3x](https://github.com/advisories/GHSA-6cf5-gc4q-fm3x) | `@sveltejs/kit` (moderate) | `examples-sveltekit`                                                                                                      | **The vulnerable feature is never used.** Private `query.batch` remote functions could collide, pairing parameters with the wrong function. Patched only in kit 3.1.1, a major, against `2.70.4`. `examples-sveltekit` has no remote functions (no `remoteFunctions` flag, no `*.remote.ts` module, no `$app/server` import), which `acceptedAdvisoryParity.test.ts` asserts. The weekly recheck fails once a kit 2 release outside the advisory's range is past the quarantine. Re-review when the app moves to kit 3.                                                                                                                                                                                                                                                                                                                                                                   |

### Retired acceptances

An override that fully patches the tree needs no ignore at all: `pnpm audit` matches advisories against _resolved_
versions, so once an override removes the vulnerable version from the lockfile, the advisory stops matching. An ignore
is for exactly two cases — no fix exists, or the vulnerable copy survives on a path an override cannot reach. These
entries were retired on that basis, or because the advisory itself was withdrawn:

| Advisory                                     | Package                   | Retired    | Why                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------- | ------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GHSA-gcqx-w48m-w2h4`                        | `deepmerge`               | 2026-11-30 | GitHub withdrew the advisory on 2026-11-16, so `pnpm audit` no longer reports it and the entry suppressed nothing. It had been accepted because `deepmerge@4.3.1`, the latest release, was in its range.                                                                                                  |
| `GHSA-3g3m-2fjr-6pw4`                        | `glob`                    | 2026-11-30 | Accepted while `js-beautify` (latest) required `glob` `^13.0.6` and 13.x had no fix. The `glob@^13.0.0` override moves that copy to `14.0.6`, past this advisory and GHSA-qxr8-q827-836c (published 2026-12-01, patched in `14.0.6`), so the ignore matched nothing.                                      |
| `GHSA-vfj7-8cjw-p6xm`                        | `braces`                  | 2026-11-05 | GitHub withdrew the advisory on 2026-10-23, so `pnpm audit` no longer reports it and the entry suppressed nothing. It had been accepted because no fixed version existed.                                                                                                                                 |
| `GHSA-rj75-hqrm-r3gf`                        | `postcss-selector-parser` | 2026-11-05 | `@tailwindcss/typography` still pins `6.0.10`, but the advisory is patched on the 6.x line in `6.1.5`, so the `postcss-selector-parser@^6.0.0` override moves that copy to a fixed version inside the major the plugin was written for. Retire the override when the plugin moves past `6.0.10` upstream. |
| `GHSA-hp3w-g68c-fv3c`                        | `sprintf-js`              | 2026-10-10 | Reachable only through `@changesets/cli`, which this repository does not use; the lockfile resolves no `sprintf-js`. The engine repository retired it too, once Changesets 3 dropped the chain.                                                                                                           |
| `GHSA-mh99-v99m-4gvg`                        | `brace-expansion`         | 2026-10-07 | Resolves to `1.1.21` / `5.0.12`, with no reference to the vulnerable `1.1.14` / `5.0.6`.                                                                                                                                                                                                                  |
| `GHSA-r4xh-jqrq-34v2`                        | `smol-toml`               | 2026-10-07 | An override moved `smol-toml` past `1.8.0`, which `markdownlint-cli2` pinned exactly. `markdownlint-cli2` 0.24 depends on `smol-toml@1.9.1` itself, so the override was removed on 2026-11-30.                                                                                                            |
| `GHSA-52cp-r559-cp3m`, `GHSA-h67p-54hq-rp68` | `js-yaml`                 | 2026-10-04 | `markdownlint-cli2@0.23.3` depends on `js-yaml@5.4.1`, outside the vulnerable range, and on `smol-toml@1.8.0`, which clears `GHSA-7w5x-hrqm-74c2`.                                                                                                                                                        |
