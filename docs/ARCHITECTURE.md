# Icon Atlas manifest and search architecture

## Decision and alternatives

**Rejected: one monolithic icon JSON file.** Fast to prototype, but every icon addition rewrites a multi-megabyte file, produces large Git diffs, blurs sheet ownership and encourages redundant coordinates and duplicated filters.

**Rejected: one JSON file per icon.** Naturally modular but creates thousands of small files, expensive I/O, difficult review of a texture as a unit, and an unnecessary burden for GitHub Pages.

**Selected: small root index + one authored manifest per atlas sheet + generated projections.** Texture sheets are already the physical distribution unit, so one manifest owns its specific 0–192 icons. One universal resolver builds all search, site, CLI and application views. The root registry is not itself a second icon list.

## Authoritative layout

```
manifest.json                     # schema smi-icon-atlas/3, style registry, synonyms, sheet refs
manifests/programming-00.json     # schema smi-icon-atlas-sheet/1, sheet and 0..192 curated entries
manifests/files-media-00.json
sheets/programming-00/atlas.png   # white RGBA, 24 × 8 cells of 96 px
sheets/programming-00/black-outline.png
source-images/                    # research provenance, never used as runtime texture
web/                              # presentation only
atlasctl.py                       # resolver, search and image contract
site/                             # derived output; ignored by git
```

`manifest.json` and `manifests/*.json` are authored inputs. The browser's `catalog-data.js`, search index, derived `rect_px` and `uv` are **generated** from them, never edited independently.

Root fields: `schema`, `version`, `pack`, `styles` (style IDs and properties), `search.synonyms` (concept-specific expansion), `sheets` (sheet manifest refs), `review_policy` and provenance note.

Sheet fields: `schema`, `sheet` (ID, category/domain, style, variant, texture path, dimensions, checksums and optional overlay), `icons` (immutable ID, `[x,y]` cell, per-crop hash, source evidence, `review` and license/provenance status).

Example reviewed entry:

```json
{
  "id": "icons.candidate.programming.r04i19",
  "cell": [19, 4],
  "review": {
    "status": "reviewed",
    "name": "Flame",
    "concept_id": "nature.flame",
    "subjects": ["nature.fire"],
    "tags": ["fire", "flame", "burn", "blaze", "burning", "heat", "hot", "combustion"],
    "aliases": ["Fire icon"],
    "art_status": "candidate"
  }
}
```

The full entry also includes the crop checksum, source image bounding box/region and provenance/license review. The row/column is **zero-based**, the origin is **top-left**, and the pixel rectangle is computed as `(x × 96, y × 96, 96, 96)`. UV is derived by dividing the rectangle by the sheet dimensions. Do not author a second rectangle that can drift from the cell.

## Semantics, names, styles and variants

- **Asset ID** addresses an existing crop and never changes because its meaning was recognized later.
- **Concept ID** is an optional semantic grouping assigned through visual review; it is *not* an executable Studio node kind.
- **Name** is human-readable and reviewed; unreviewed names are generated from their actual grid position.
- **Tags** describe what is visibly present. No broad generic keyword stuffing.
- **Aliases** record other human names for the same pictured subject.
- **Synonyms** are curated *concept-level* query relations (e.g. picture/image/photo) and never imply all matching images are equal.
- **Domain** is the collection/sheet's origin, not necessarily a full ontology of the icon's meaning.
- **Subjects** represent cross-domain topics such as `nature.fire` so the flame can live in the programming sheet yet be browsable under Fire.
- **Style** is declared once at the sheet level (`white-geometric-monoline`) and inherited by all entries. New styles can be added as new sheets and referenced by their IDs.
- **Review status** (`reviewed`/`unreviewed`) is separate from artwork quality and licensing clearance.

## Search and filtering

Search uses normalized case-insensitive tokens, AND across query tokens, curated synonyms and weighted fields: exact ID/name > aliases > tags > subject > domain > style. Do **not** use raw substring matching, which produces false positives (e.g. `ram` matching `programming`).

Filters are derived from the catalog data: domain, style, subject and review status. Neither UI nor client projects maintain their own tag registry.

## Renderer contract for any application

1. Read the root manifest and each `sheets[].manifest` once (or consume a *generated* compact index).
2. Resolve a stable icon ID to the owning sheet and cell. Cache the 2304×768 atlas **once per sheet**, not 192 individual files.
3. For ordinary rendering, crop the 96×96 region of `atlas.png` with alpha blending.
4. For recoloring, use `atlas.png` **alpha** as a mask for the user-selected color, and optionally draw `black-outline.png` as a separate outline pass.
5. Unknown IDs display the application's usual fallback. Report nonfatal diagnostics; never infer a programming type or operation from the icon alone.
6. The browser's individual PNG download filename remains `<immutable-icon-id>.png`.

The same pack can serve Studio, websites, native apps, games, and toolkits. No special-case Studio registry is required.

## Versioning and migration

v0.3.2 `manifest.json` was `smi-icon-atlas/2` and contained every icon inline. v0.4.0 `manifest.json` is `smi-icon-atlas/3` and links to per-sheet JSON; code reading the old inline shape must use `atlasctl.load()` or implement the documented resolver. The pixel atlas artwork and IDs remain unchanged. Generated browser data still arrives as `window.ICON_ATLAS_DATA`.

Original raw source images and QA screenshots are retained for provenance. Duplicate `foreground-mask.png` files were removed only after byte-for-byte matching their corresponding atlas PNGs. `inspection-preview.png` is for authors, not production rendering.

## Visual Atlas v0.7 optional animation extension

The existing root registry and per-sheet icon manifests remain authoritative and unchanged. The separate `smi-visual-pack/1` schema accepts optional `duration_ms` and `playback` on compositions. Composition layers accept **tracks**, each containing a named numeric property and strictly increasing `keyframes` with `time_ms`, `value`, and optional `easing` (`linear`, `smooth`, `step`). Valid properties are `x`, `y`, `opacity`, `scale_x`, `scale_y`, `rotation_deg`. Frame count derives from referenced sequences; it is never duplicated as an authored field.

The pure `web/timeline-core.js` handles interpolation and time normalization for both the preview and Node tests. A composition renderer uses the evaluated fields without mutating the authored manifest. Old packs with no tracks remain unchanged. When exported, the builder writes the same optional fields into portable pack manifests. PNG-frame ZIPs contain rendered images plus `frames.json` timing metadata; those are convenience outputs, not an authored source of truth. Game engines may consume the portable pack natively or use flattened frames.

Tracks are deliberately limited: no arbitrary code, event scripts, networking, shader expressions, or transitions requiring physics. Future texture-channel animation should extend the controlled property vocabulary rather than embedding executable expressions.

X/Y keyframe values are **additive displacements** relative to a layer’s `offset_px`. The builder scene uses the same rule so exported and reimported manifests render at the same coordinates.

## Relationship view boundary (modular evolution)

`web/relationship-view.js` owns relationship presentation: focus history, viewport,
filters, node/evidence rendering and pointer/keyboard navigation. `web/app.js`
continues to own catalog acquisition, exact visible entry resolution, asset preview
and the shared graph/Builder dock. The view accepts only the existing resolver
and narrow presentation callbacks; it neither fetches archives nor derives
relationships. The underlying `collection-core.js` remains the semantic authority.
Browser smoke exercises actual catalog traversal, keyboard activation, back/forward,
branch truncation, viewport retention, mobile and no neighbor ZIP loads. The public
catalog and Builder APIs remain unchanged. This is an internal module boundary,
not a generic graph SDK or independent service.

## Hub integration preparation: public preview visibility

The operator prioritizes Visual Atlas and Interactive Tabletop before Nexus for future Hub presentation integration. The public catalog retains its existing rendering clock, asset resolver and navigation. The browser preview frame loop now cancels its pending animation frame when the document becomes hidden and restarts with a fresh timestamp when visible, preserving user Play/Pause intent; a late offscreen detail result cannot repaint a hidden document. Builder has a separate existing owner-managed visibility control and is not changed by this slice. The browser smoke uses controlled visibility events and the real preview clock to verify freeze, resume and paused state. This is only owner-local rendering preparation: it is not a cross-origin Hub suspension contract, does not cancel all archive/network work, does not serialize private Builder state and does not authorize embedding or access to private bags. Independent launch remains the supported path until the owner and Hub qualify explicit presentation and lifecycle boundaries.

Initial qualification 49063091874 passed structural, collection and rendered-state checks, then the new paused-clock fixture failed because it sampled the label before the Step action's next preview frame. Await two actual animation-frame callbacks before measuring, then assert the same paused label separately while hidden and after restoration. No renderer logic changed in this correction; exact full qualification remains required.

The follow-up reuses the same visibility policy and preview clock, but schedules frames only while an actual public asset inspector is active. Closing, changing selection or failing to load an asset stops the old loop; opening a valid inspector restarts it, retaining the existing user playback behavior. The Chromium regression observes the actual inspector frame scheduling before close, during idle, and after reopening. This is not full application suspension: catalog/archive work, private Builder state and cross-origin presentation remain separate owner responsibilities. The existing catalog includes Builder/My Bag and other application links; do not embed it as a supposedly public-only workspace without an explicit owner presentation boundary.

## Public catalog presentation candidate

The same authored index template generates `catalog.html` at site build time by excluding marked standalone-only UI and private Builder/My Bag scripts. The catalog document selects a fixed presentation mode from its generated markup, not a query parameter or account role. It uses the same catalog, resolver, navigation, inspector, graph and preview scheduler; no second data authority. Standalone `index.html` keeps its current behavior, including Builder and demo entry points. The catalog presentation omits Creator tools, Builder launch/dock/drag paths and demo navigation; public asset downloads and preview remain owner-controlled. Chromium qualification must verify real browsing, preview, direct reload and responsive layout, and no private storage access or Builder resource acquisition. This is not a security boundary on the shared GitHub Pages origin, an authorization contract, or an embedded application. Keep independent launch supported; later Hub integration requires separately reviewed origin/sandbox/navigation, lifecycle acknowledgements or frame disposal, and actual cross-origin acceptance. No new protocol, permission, private data exposure or Builder changes are implied.

## Cross-origin presentation qualification candidate

Before Hub integration, the public catalog must work inside an opaque-origin browser sandbox with only script execution enabled. The new test uses two loopback origins, real catalog assets and an explicit credential-free public CORS fixture. It checks actual asset inspection, owner URL updates, denied parent/document and private store access, no parent referrer or cookie on frame navigation, removal of the child document and a fresh launch. No owner state restoration, real Pages CORS support, security grant or Hub deployment is inferred from a fixture PASS. If the opaque sandbox cannot run the real renderer, diagnose the exact dependency; do not weaken isolation to make a test pass. The supported standalone Atlas and private Builder paths remain unchanged. Hosted CORS and browser behavior, navigation policy, bounded owner checkpoint and actual Hub task transitions require separate evidence before enabling the workspace.

First sandbox qualification 49154956103 passed the existing catalog, Builder and rendering tests but failed at the child document load (empty iframe body). The fixture now serves the parent over a real separate HTTP listener, records navigation headers at the receiving catalog server, continues allowed requests without querying paused-request headers, awaits frame detach explicitly, and prints bounded failure diagnostics. Preserve all isolation and real preview assertions. This correction addresses the fixture transport hypothesis, not a demonstrated application-runtime fault; exact revised CI is required. No runtime changes or relaxation of sandbox permissions.

## Hosted catalog compatibility gate

Exact #80 head 6f244490 passed the full Atlas suite (49156453634) and merged f0c6a4fd23c4be393bd57bde9909d6bc92dbbe94. Extend the same sandbox regression to the official HTTPS catalog, after exact hosted catalog/immutable archive verification in the existing read-only Pages verification job. The hosted mode changes only the child endpoint (existing verifier LIVE authority), not browser isolation or response headers. Fresh context, fixed project URL, no provider credentials, no persisted checkout credentials, no CORS override and no new deployment permission. Browser navigation headers are inspected only after navigation. Keep the actual local receiving-server assertion as well. A hosted PASS establishes real hosted browsing, preview, isolation and frame disposal/relaunch for that tested deployment, not checkpoint restoration, arbitrary origin support or Hub integration. A failure blocks the hosted compatibility claim; leave standalone launch available and diagnose before embedding. No runtime, hosting, private Builder, identity or shared-platform changes.

## R4c catalog navigation checkpoint input candidate

Reuse the catalog's existing owner-defined route (view, query, scope, sort, facets and selected public asset ID), not a separate serialized application object. A versioned `#smi-catalog-workspace-v1=` fragment carries a bounded canonical URLSearchParams string to the fixed catalog entry; the initial HTTP request excludes this fragment. Only the generated public catalog presentation consumes it, after the current catalog is loaded. Reject unknown/duplicate parameters, malformed/noncanonical encodings, invalid view/scope/sort, control characters, oversized input or conflicting normal query. Reconcile asset identity with the current catalog; missing asset produces a visible explanation and restores the browse route, never a substitute. Stale filters remain ordinary zero-result filters. Use history.replaceState and the existing route and inspector pipeline, not external navigation. The catalog presentation declares no-referrer. This is a recoverable current-public-catalog navigation reference, not a pinned historical revision, exact renderer/control/scroll snapshot, authentication grant, private state or persistent storage. Initial owner test replays an actual browsing/asset URL into a fresh document and exercises malformed/stale input and standalone isolation. No checkpoint publication/message receiver or Hub restoration yet; exact-origin child-to-parent transfer and task-local retention require separately qualified owner/Hub work. No new service, generic bus, wildcard target, private Builder or authorization change.

R4c #82 initial head 43f69f7ad88ede81851d47321611c4dc6eddeb95 failed full qualification 49181396983 only after real search, sort, preview and selected-asset recovery succeeded: existing syncRoute deletes/reinserts browse fields, so the equivalent restored URL orders asset first. Compare sorted decoded key/value pairs preserving multiplicity, not raw ordering; all field/asset/invalid-input assertions remain. Extend the existing opaque-origin local AND official hosted browser regression to replay the real observed owner checkpoint into a new frame after disposal and fresh-launch checks. Assert exactly one new queryless navigation, exact semantic state, private storage/parent denial, no referrer/cookie and no parent navigation. The test runner has privileged frame URL observation; production Hub still must not read that URL directly. No production runtime change in this correction. Full exact qualification and hosted verification still required.

## R4c owner checkpoint sender candidate

Owner #82 merged b1df435767e4d224fb6af106021fad41ecd07cbe; full Pages 49196360444 and official hosted replay PASS. Hub draft #97 exact eb8a57e8f40f73feeb3806e0e10c5a5016e49da4 passed Web 49196545059 and Hub 49196544985 with its synthetic sender. This owner extension consumes the reviewed Hub fragment `#smi-catalog-hub-v1=<32 lowercase hex instance>:<canonical URLSearchParams route>` only in the public catalog and only inside a frame. Reuse the same bounded parser and canonical route pipeline as standalone checkpoint replay. Emit only `{type:"smi.atlas.catalog.checkpoint.v1",instance,route}` to the literal approved Hub origin `https://superior-mi-hub.onrender.com`. Route is a valid bounded string (empty is Discover) or null for unavailable/pending/invalid state. Wait for initial catalog and selected asset resolution before publishing. On route/inspector changes publish the current owner route; invalidate stale asset while a new selection is pending. No messages to arbitrary parent origins, no received commands, wildcard, private state, browser storage, account data, or new authority. Instance correlates, not authenticates; exact target is not a permission grant. Browser qualification uses a synthetic parent response at the exact approved origin with real owner child responses, plus unrelated parent rejection. Hosted verification exercises the actual published child, not a real Hub deployment; separate combined Hub acceptance required. No provider/configuration changes.
