# 0005. Settings Appearance and About

**Date**: 2026-12-07
**Status**: In Progress

## Summary

You can choose Default, Dark, Light, or System, and the choice applies across the app. The app saves your choice on the device without account sync. About stays static, while a separate Tools used screen shows the technologies behind the app and production licenses summarized by type.

## Context

Settings already shows trading access, alerts, and privacy information. The app currently fixes the root navigation to a dark theme, and its Obsidian colors are used throughout the screens. A setting that changed only one screen would leave the app inconsistent.

The About information needs to describe the market API and Solana RPC provider without exposing server addresses or credentials. Production dependencies also change with the lockfile, so the license summary is derived from generated catalog data at render time instead of being maintained by hand. The summary groups packages by license value and shows counts rather than listing every package.

This feature refines the always dark appearance requirement in [0002 mobile UI foundation](0002-mobile-ui-foundation.md). That spec remains the record of the original shell and its other requirements.

## Requirements

**User stories**:

* As a trader, I want to choose how the app looks so that it matches my preference or device.
* As a user, I want to inspect the app APIs, the tools it uses, and the license types in the build so that I understand what the app uses.

**Acceptance criteria**:

* **AC-1**: Settings offers four radio options named Default, Dark, Light, and System. Default is selected when no preference has been saved.
* **AC-2**: Default uses the existing Obsidian palette. Dark uses `Colors.dark`, Light uses `Colors.light`, and System follows the device between `Colors.dark` and `Colors.light`. System never resolves to Default. The selected appearance applies across screens, navigation, status bar, and native system appearance.
* **AC-3**: The app saves `appearanceMode` on the device, using `expo-sqlite/kv-store` on native and browser `localStorage` on web. It reads the saved value before showing app content. Web server rendering does not access browser storage, and browser content stays gated until hydration and the storage read complete. It does not sync the value to an account.
* **AC-4**: A missing, invalid, or unreadable saved value selects Default. A read failure shows “Could not load your appearance setting. Default is in use.” inline in the Appearance section. A save failure leaves the prior radio choice selected and the prior theme active, and shows “Could not save your appearance setting. Your previous choice remains.” inline.
* **AC-5**: Appearance appears near the top of Settings and About App appears at the bottom with a link to Tools used. The existing Settings sections remain. The four choices expose radio semantics and selected state to assistive technology, and each control has a target at least 48 dp high.
* **AC-6**: About App statically lists `GET /api/tokens`, `GET /api/tokens/:mint`, and the generic label “Solana RPC provider.” It does not name an undocumented vendor or show health routes, server origins, RPC URLs, database URLs, or credentials. Rendering the information makes no network request.
* **AC-7**: A link on Tools used opens externally only after the user selects it. A recognized SPDX identifier links to its official SPDX page. An SPDX expression is displayed as supplied, without a generated link. A tool link uses an exact public URL in project or provider documentation, and the Solana RPC provider stays a generic label without a link. If a link cannot be opened, the app stays on its current screen and displays an error.
* **AC-8**: The license catalog contains every package reachable from root production dependencies in the lockfile, including transitive, optional, and resolved peer dependencies. It excludes dev only dependencies. It is generated at build time. Entries are sorted case insensitively by package name, then by version string, and show the package name, version, and license value when available. The catalog feeds the grouping shown on Tools used.
* **AC-9**: A package with no license metadata is grouped under “License details unavailable” and has no guessed license link. When metadata contains a non SPDX value, the summary shows that value exactly and does not create a link. The generator reports missing license metadata as nonblocking build warnings. It fails the build if the lockfile is missing or unreadable, or if catalog generation fails.
* **AC-10**: A dedicated `/tools-used` screen shows a curated list of tools with their purpose and links, followed by production licenses summarized by license value with package counts. It does not list individual packages, show version numbers, or make any network request. License types are sorted by count descending, then by label, and the screen states the total package and license type counts.

## Options considered

### Option 1: Extend shared app appearance and generate static license data

Use one appearance setting for the app, save it locally, and generate license entries from the production lockfile. Keep the API summary static and put the curated tools list and summarized license types on their own screen.

**Pros**:

* The selected palette remains consistent across screens and navigation.
* The About content works without network access and does not expose server configuration.
* The license summary stays current with the lockfile and does not crowd Settings.

**Cons**:

* Theme tokens and navigation need coordinated updates across the app.
* The license generator must run in every build path that packages the app.

### Option 2: Keep appearance local to Settings and maintain a fixed tools and license summary

Add a selector to Settings without changing the app wide theme, and maintain the tools and license summary by hand.

**Pros**:

* Requires fewer changes to the current screens.
* Does not require a license generation step.

**Cons**:

* The selected appearance would not apply to the rest of the app.
* A hand maintained list can omit or misstate transitive dependencies.

### Option 3: Fetch About, tools, and license data at runtime

Load provider information, tools, and license data from a remote service when Settings opens.

**Pros**:

* Information could be updated without releasing a new app build, without regenerating the license catalog.

**Cons**:

* Settings would depend on network availability and a remote service.
* A runtime service could expose private configuration or return data unrelated to the shipped lockfile.

## Decision

**Chosen option**: Option 1: Extend shared app appearance and generate static license data.

Use a shared appearance mode and palette across the app. Persist the mode locally, show static About information, and generate the license catalog from production lockfile metadata for a summarized view on Tools used.

## Rationale

The app already has shared Obsidian tokens and root navigation, so a shared appearance state is the direct way to make each choice consistent. The confirmed palette mapping preserves the current look as Default while allowing the requested Light, Dark, and System modes. Local storage fits a display preference and avoids adding account behavior.

The API summary does not need live data, and the license summary is derived from the exact production dependency graph shipped in a build. Generating the catalog from the lockfile is more reliable than maintaining entries by hand, while grouping it on a separate screen keeps both Settings and the license section readable. The curated tool list is static content with exact public links.

## Feature design

**Data model sketch**:

| Record | Fields | Storage and rules |
|---|---|---|
| Appearance preference | Required `appearanceMode`, enum `default`, `dark`, `light`, or `system` | One local key named `appearanceMode`. Native uses `expo-sqlite/kv-store`; web uses `localStorage`. Initial value is `default`. No relationships or account sync. |
| License catalog entry | Package name, package version, license value or unavailable state, optional external link | Generated static build data by traversing root production dependencies and their dependency, optional dependency, and resolved peer dependency edges in the lockfile. Exclude dev only dependencies. Read license metadata from installed package metadata when available. Keep separate versions as separate entries and sort case insensitively by package name, then by version string. |
| Tool entry | Name, purpose, exact public URL or null | Static curated content. The Solana RPC provider has no link. |
| License summary | License value or unavailable label, package count, optional SPDX URL | Derived from the generated catalog by grouping on license value, sorted by count descending then case insensitively by label. Never lists individual packages. |

**State transitions**:

| Current state | Event | Result |
|---|---|---|
| App starting | A valid saved mode is read | Apply the saved mode, then show app content. |
| App starting | No saved mode exists | Apply Default, then show app content. |
| App starting | The saved value is invalid or cannot be read | Apply Default, show app content, and report the read failure in the Appearance section. On web, keep browser content gated until hydration and the `localStorage` read complete. |
| A mode is active | The user selects another mode and saving succeeds | Save the new value, then apply it across the app. |
| A mode is active | Saving the selected mode fails | Keep the prior saved and active mode, and report the error in the Appearance section. |
| System mode is active | The device appearance changes | Switch between the Light and Dark palettes without changing the saved mode. |

**API surface**:

No endpoints are added or called for this feature. About displays the two existing market routes and a static Solana RPC provider label. Tools used renders local tool data and the generated license catalog.

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Render the Appearance choices | Four labels and their selected state | The `appearanceMode` enum and its locally saved value, or Default when no valid value exists |
| Resolve the active palette | Obsidian, light, or dark colors | Existing `Obsidian` and `Colors` tokens in `src/constants/theme.ts`, plus the device color scheme for System |
| Report a storage failure | Inline read or save error | The local storage operation result |
| Render About App | `GET /api/tokens`, `GET /api/tokens/:mint`, and “Solana RPC provider” | Static app content, using the existing API documentation for route names and a generic provider label because no public vendor name is documented |
| Render a tool | Name, purpose, and exact public link | Static curated list in `src/features/about/tools.ts` |
| Render a license summary | License value, package count, total package count, and optional SPDX link | Production dependency closure in `package-lock.json` and installed package metadata |
| Report missing license metadata | Count grouped under “License details unavailable” | The license catalog generator output |
| Open a tool or license link | Destination and any open failure | An exact public tool URL or a recognized SPDX identifier; otherwise no link |

**Key invariants**:

* Default always means the existing Obsidian palette. System never selects Obsidian.
* App content is not shown until the saved appearance value has been read or Default has been selected after a read failure.
* A failed save never changes the active mode.
* About content is static and never includes server origins, health routes, database addresses, RPC URLs, or credentials.
* The license catalog represents production dependencies in the build lockfile, including transitive dependencies.
* Missing or non SPDX license metadata never produces a guessed identifier or URL.
* The license summary never lists individual package names or versions.
* About and Tools used render static content only and make no network request.

**Security model**:

No authentication is needed. The appearance value is a non sensitive local preference and is not synced. About and Tools used contain only static public route names, tool names, purposes, and exact public URLs. Do not expose server configuration or credentials in the app or generated catalog.

**Configuration required**:

No new environment variables or credentials are required. The app interface configuration must allow automatic system appearance, while the selected mode controls the resolved app palette and native system appearance.

Add a `licenses:generate` package command backed by `scripts/generate-licenses.mjs`. It writes `src/features/about/licenses.generated.ts`. Run it after dependency installation, before local app bundling, before `server:build`, and from the EAS native build post install hook. A failed generation blocks bundling. Missing license metadata remains a nonblocking warning. Tools used derives its summary from that generated file at render time and needs no separate data file.

**Critical test scenarios**:

* Launch with no saved value and confirm Default is applied before app content appears, verifying **AC-1**, **AC-2**, and **AC-3**.
* Select each mode and confirm the palette updates across screens, navigation, and native system appearance, verifying **AC-1**, **AC-2**, and **AC-5**.
* Change the device appearance while System is active and confirm it switches only between Light and Dark, verifying **AC-2**.
* Simulate missing, invalid, unreadable, and unwritable preference storage. Confirm the fallback, selected radio state, active mode, and exact inline messages, verifying **AC-3** and **AC-4**.
* Open About App and confirm it displays only the approved route names and provider label without making a request, verifying **AC-6**.
* Generate the catalog from a lockfile fixture containing direct and transitive production dependencies, multiple versions, and missing license fields. Confirm inclusion, sorting, unavailable text, nonblocking warnings, and that grouping produces the expected license types and counts, verifying **AC-8**, **AC-9**, and **AC-10**.
* Open Tools used and confirm the curated tools and summarized license types with counts and no per package list. Test a failed external link and confirm the app remains on the screen with an inline error, verifying **AC-7** and **AC-10**.

## Build plan

1. Implement the shared appearance mode, local storage adapters, startup read, Settings radio controls, and an end to end selection path into the root theme. Verify the four modes and storage failures with focused tests, satisfying **AC-1**, **AC-2**, **AC-3**, **AC-4**, and **AC-5**.
2. Replace fixed theme use in every existing screen, navigator, status bar, and native system surface with the resolved palette. Update the app interface configuration and verify System changes when the device appearance changes, satisfying **AC-2**.
3. Add `scripts/generate-licenses.mjs` and the `licenses:generate` command. Generate `src/features/about/licenses.generated.ts` by traversing the lockfile production dependency graph and reading installed package metadata. Run the command after dependency installation, before local app bundling and `server:build`, and from the EAS native build post install hook. Fail on lockfile or generation errors, but report packages missing license metadata as nonblocking warnings, satisfying **AC-8** and **AC-9**.
4. Add the static About App summary with a Tools used link at the bottom of Settings, plus a separate `/tools-used` route with the curated tool list and grouped license summary. Keep external link errors in the app and confirm neither About nor Tools used makes requests, satisfying **AC-6**, **AC-7**, and **AC-10**.
5. Run the required lint and type checks, then verify the Settings and Tools used screens using the existing server on port 8081. Do not start a replacement server. Recheck all acceptance criteria, satisfying **AC-1** through **AC-10**.

## Consequences

**Positive**:

* Users can choose an appearance that applies consistently across the app.
* Their preference remains local and does not require an account or server.
* The license summary is tied to the production lockfile and can be read without network access.

**Negative / tradeoffs**:

* Appearance support touches shared colors, navigation, and native system presentation, so every existing screen must be checked.
* The generated license catalog adds static data to each app build and depends on the generator running in every build path.
* The summary hides individual package names and versions; they remain in the generated catalog.
* When storage cannot be read, the app uses Default until the user can save a preference successfully.

**Neutral**:

* The new appearance behavior refines one requirement in the mobile UI foundation spec. Its other screen and navigation requirements remain unchanged.
* No server endpoint, database table, account sync, or runtime license service is added.

## Follow-up

* [ ] The official Expo SQLite skill could not be installed because the skill CLI was blocked by the Git `core.fsmonitor` security policy. Consider retrying after that policy permits the normal installer.
