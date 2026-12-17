# Universal asset and ruleset architecture

Status: first contract candidate, 2026-11-27. This document is the cross-project design baseline, not a claim of complete gameplay integration.

## Principles
- Atlas is the content authority: artwork, concept definitions, portable suggested mechanics, relationships and spatial payloads. Hex World owns terrain, placement, physics, collision and world instances. Tabletop or other host owns gameplay authority, inventory, time, random draws, transactions and saves.
- Separate stable visual asset IDs, concept IDs, versioned ruleset IDs and host instance IDs. Legacy art and unresolved concept_id discovery hints remain valid. No bulk renaming or forced gameplay metadata.
- Original authoring and familiar numerical defaults are CC0 when rights permit; attribution appreciated, not required. Preserve separate third-party licenses/notices. No proprietary rules compendium or official compatibility claim.
- Data is not code. Do not execute scripts from content. Unsupported capabilities must be diagnosed; missing is unknown, not zero. Definition values are editable defaults, not requirements imposed on a host.
- Visual representation (pixel size, pivot, crop, spatial.height_ft visual hint) and physical dimensions (real-world scale) are distinct. Do not derive physical collision automatically from pixels.

## First milestone: canonical concept records
Optional pack-level concepts use smi-concept/1. An existing visual asset's concept_id links to a definition; several visuals may share it. A declared definition must be linked to at least one visual in the same ZIP; duplicate declarations inside one ZIP reject. Identical definitions can coexist in separate imported bags, conflicting definitions reject. Unresolved legacy concept IDs remain hints, not errors. No requirement to enrich old assets yet.

Physical properties use SI: width_m (local lateral), depth_m (local forward), height_m (vertical), mass_kg, capacity_l. All positive when present; omit unknown. These are suggested concept properties, not authoritative collision or rendered sprite scale. No automatic conversion to the existing visual height hint.

Defaults is a map keyed by versioned rule module IDs such as smi.rules.d20/1. Each profile maps namespaced stat keys to one of quantity (finite value and unit), dice (count, sides, integer modifier and unit), boolean. These are bounded typed data, not executable formulas. Units are identifiers (e.g. hp, s, count); the shared stat registry and conversion rules are future work. No implicit conversions. The test fixture tests 2d4+2 HP, 5 HP, a bonus action cost, use duration/cooldown and optional empty-container policy. Values are illustrative independently authored defaults, not a specific tabletop rules license.

The shared collection resolver preserves declared concepts across multiple manifests, and selected public/private exports preserve only definitions linked to chosen visuals, together with concept license notices. Imports keep bag ownership. The pure resolveDefaults helper selects explicit modules; overlapping unequal keys reject instead of stacking, unknown modules reject. Explicit application overrides of selected keys preserve units and boolean/numeric category; a dice magnitude may be replaced by a flat quantity of the same unit. Output is copied, not a mutation of source. No random rolls or consumption occur in this helper. This is not a full rule-module registry or runtime transaction engine.

## Next phases and acceptance gates
1. **Live provider and retention:** keep public-catalog.json derived from approved manifests. Add concept summaries and locators once cross-archive ownership/retention is defined; resolve versioned dependencies lazily by exact digest and cache. Static Pages can serve the first provider; immutable release retention issue #47 is a prerequisite to durable saves. Export and runtime must share resolution semantics. Old saves must recover pinned bytes or report missing data.
2. **Typed registry:** define unit/type/aggregation/range semantics, versioned independently composable dice, d20, flat, proportion, turn, action economy, AP and real-time modules. Validate profile conflicts and supported operations. No implicit active ruleset or mixing conflicting healing interpretations. Host overrides before instance modifiers; original definitions stay immutable. Existing stat-core and stat_profiles retain their preview runtime role; reuse/extend only when semantics match.
3. **Functional graph:** explicit typed relationships for visual roles, recipes, inputs/outputs, locks/keys, traps, harvesting, equipment and effects. Model transformations as host transactions; returning an empty bottle is an optional rule/policy. Recipe inputs distinct from reusable tools, catalysts and byproducts. Reverse links derived, not independently maintained. Render dependency DAG is separate from semantic relationships that may legitimately form cycles (bottle -> potion -> bottle). Only dependency edges traverse export/load closure; no unbounded graph chasing. Add actions only with all-or-nothing validation, target rules, costs, timing, typed effects and host permissions; never let animation markers authorize damage.
4. **Spatial assembly:** physical bounds are not a footprint. Define local anchor/frame, occupied volume, required empty/excavation volume, clearance, support, entrances/connectors, floor/room/environment regions, nested components and payload grid representation. Independent floor footprints, negative elevations, and sparse irregular geometry are supported goals. Reuse Hex World's smi-hex-prefab/1 and validated World.apply/edit-plan history, not a second terrain model. Atlas distributes versioned host-specific spatial payloads; Hex World rotates and translates coordinates, checks unknown geometry, clearance, support, collisions, affected entities and materials, previews excavation/foundation edits and commits one atomic reviewed plan. Never automatically carve terrain on load. Continuous same-world caves and buildings, not portals unless intentionally authored. Other grid payloads require explicit adapters; no automatic exact conversion. Reject recursive assembly dependencies.
5. **Animation/effect relationships:** preserve canonical regions, sequences, state sets, compositions and spatial.views. Add typed presentation markers, attachments and linked effects/audio only once an event contract is defined. Host owns movement and effect authority; six-view accuracy requires qualified physical camera convention.
6. **Editing/discovery/AI:** extend existing catalog/Builder/inspector rather than a second database. Capability search must distinguish declared, structurally valid, supported, host-qualified and artist-reviewed. AI and manual requests resolve the same pinned data and validated plans. No speculative migration of entire catalog until pilots pass.

## Qualification pilots
- Potion + empty bottle: same concept across icon/world representation; d20/flat alternatives; AP/real-time; return/discard policy; recipe and resource transaction. Reject duplicate or partially applied consumption.
- Sword: dimensions, equipment slots, wear, repair, sheathed/drawn visual states; no duplicate item instances when appearance changes.
- Chest/key/trap: lock interface, detection/disarm, opening visual, contained items, optional trap event; reject unauthorized interactions.
- Fireball: icon, cast/release/impact visuals, linked effect, selected ruleset damage; no damage triggered from rendering.
- Tree/rabbit: scale, harvesting or mobility, view/state transitions, environmental response.
- Tavern/cave: unequal floor bounds and negative levels, narrow entrance, explicit voids, rotation, conflicting terrain, undo and exact save/reload. Use actual Atlas content in Hex World, not a mock second renderer.

## Delivery order
First contract and import/export tests; then provider retention and registry; then transaction/relationship slice; then spatial pilot and host qualification. Keep full repository CI and existing asset QA. Each milestone gets one cohesive tested candidate; do not bulk-add speculative metadata. The first milestone does NOT implement gameplay, a public concept index, recipe execution, geometry ingestion, or automatic Hex World bindings.

## Patch C/D candidate: semantic graph and state projection

See [content graph](CONTENT-GRAPH.md). Typed semantic links and reverse discovery, concept summaries, independent enum/ratio state axes and role-based visual selection reuse the existing collection core. This is not yet a cross-archive loader, gameplay transaction engine, or spatial assembly format. Source definitions stay canonical, and missing art does not invalidate gameplay state.

## Patch E/F contract slice

See [declarative concept actions and production](CONCEPT-ACTIONS.md). Bounded semantic requirements/operations, contributor-resolved magnitude references and optional policy guards support recipe, item transformation and equipment interaction declarations. Pure planning never authorizes or commits a host transaction; equipment/material registry and actual host execution remain pending.

## Patch A: immutable archive provider
Current catalog retains legacy demo/<slug>.zip compatibility aliases and projects immutable_zip from archive_sha256, as archives/sha256/<digest>.zip. The exact generated bytes are copied, never re-encoded. Discovery requires no ZIP download. The main-only retention job runs after the full build/browser gate, appends qualified archives to the dedicated atlas-archive-retention Git branch (no force push), and materializes retained bytes into Pages. First bootstrap imports only the immediately preceding live approved catalog's verified ZIPs; pre-bootstrap historical pins cannot be guaranteed. A missing branch after immutable publication, hash mismatch, oversized blob or site budget exhaustion blocks release; never evict retained saves. Historical archives are retained content, not searchable current publication entries. Current aliases remain for existing browsers/hosts; Hex World should prefer immutable_zip when available and explicitly recover legacy pinned aliases via the known provider's digest locator after qualification. No new server, no new catalog, no texture streaming within ZIP. Git storage and Pages size are finite; storage migration will be required before the budget gate. PR tests use an isolated fake prior catalog and two successive releases; actual branch bootstrap and live cross-origin host checks require main deployment. See #47 and #53.

## Capability discovery offers

Optional `concept.discovery_offers` is a bounded map of offer IDs to a role and a conjunction of requirements. An independently authored enhancement, tool, effect or resource describes what it needs; older targets need not enumerate it. An offer is a discovery assertion, not an action, attachment instruction, dependency or proof of host support. Preserve the existing semantic graph and exact runtime resolver. The initial operators are `capability.has`, `interface.has` (existing representation interface names), `fact.equals` (boolean, enum, quantity), `quantity.range` (inclusive same-unit bounds). Scopes are concept, representation, context. Empty requirements and executable expressions are rejected. No implicit class inheritance or chaining; missing facts stay unknown. A known contradiction dominates missing information. A scope without requirements is not a positive support certificate.

The existing catalog projects optional authored concept physical values and offers alongside capabilities, relationships and representations. The shared collection core `createDiscoveryIndex(catalog,{catalog_sha256})` derives one in-memory index from a validated current catalog. It accepts explicit exact subject/offer locators and optional typed query context, returns distinct compatible/unknown/incompatible groups with totals, bounded results and requirement-level evidence. `catalog_sha256` is caller-supplied snapshot identity, not verification by this pure function; the existing exact provider remains authoritative for archive retrieval. Known concept capabilities and same-owner concept definitions plus existing asset interfaces provide positive evidence. Unresolved cross-pack concept hints and absent declarations are unknown. Legacy/hidden/unpinned assets remain browseable by existing mechanisms but are excluded from exact compatibility lookup. Host context is labeled as such. No permissions, art-review status, actual render compatibility certification or consumer qualification are inferred. `rankEligible` for reverse asset queries applies existing `rankRelated` to all eligible candidates, with explicit semantic/color/style weights, evidence dimensions and unranked retention; similarity is not a mandatory filter or probability. Use the same query in either direction, never store every calculated relationship in each manifest.

First qualification pilots: add dark/light offers to a new catalog snapshot and show both directions discover them on unchanged sword definitions; independent mechanical/render scopes, unknown legacy metadata, explicit contradictions, exact locator mismatch, units and false/zero handling, deterministic bounded results; then seasonal fern/overlay and numeric HUD resources with the same matching contract. Existing pinned instances and dependency closure remain unchanged. Actual published offers, exact provider verification, real-browser Inspector, host acceptance, more complete context/physical predicates, indexing benchmarks and wider metadata enrichment require subsequent qualification. No existing asset migration or new global registry.

### Public Inspector presentation

The existing asset-detail relationship panel consumes `createDiscoveryIndex` directly. Its index is built once from the same public catalog response; SHA-256 is computed from the exact response bytes to identify that snapshot, not to establish authenticity. Catalogs without offers do not build a discovery index. Unsupported crypto or invalid optional discovery projections disable only discovery. Forward results group matched declarations, incomplete evidence and contradictions; reverse queries run when the user expands an authored offer. Each result shows separate concept, representation and context statuses plus requirement evidence. Navigation checks the exact archive digest against the current catalog and uses an existing visible same-owner representation; it does not invent an image or retrieve a ZIP until the user chooses the existing detail action. Each group displays at most eight results with the full count. No context or host qualification is guessed. No offer is activated by browsing. Private Builder imports need a separately qualified identity/provenance adapter to the same discovery contract; do not silently associate an imported or historical asset with the latest public concept.

### Builder and first authored content pilots

The Builder hashes validated imported ZIP bytes and projects only that archive's authored concepts and interfaces into the same matching engine. Its local scope identifies the exact archive SHA-256, not a public catalog or downloadable locator. A selected asset can use the current public discovery index only when its actual ZIP digest equals its current public owner digest. Otherwise the view stays within the selected bag (including historical and private archives); loose images and unpinned loose manifests do not claim public identity. Shared ownership respects the active bag before the default library owner. Nothing is uploaded or activated. A future explicit multi-bag query needs conflict-aware version selection rather than merging unrelated private concepts by name.

The seasonal fern metadata pilot maps its four existing regions to an explicit season axis, with the original state-set selector retained. Royal Forge's configurable resource meter exposes discovery offers derived from its four authored slot interfaces. The existing slot options remain authoritative; interface discovery alone does not grant attachment permission. The pilot changes only two manifest/collection versions and metadata, not artwork. Visual and host review are unchanged. `tools/discovery_enrichment.py` produces read-only, SHA-identified suggestions from existing slot contracts and unlinked state sets; conflicting authored offers are flagged, not overwritten, and state semantics require review. No batch rewriting or invented damage, scale, or environment attributes.

### Interactive relationship explorer

The public Inspector opens a contextual graph dock from **Explore relationship web**, alongside the same reusable Builder controller. It derives static adjacency from the same public catalog's concept relationships, same-owner representations and direct render references (projected by the existing build traversal). On focus, the current discovery resolver evaluates capability offers in both directions; the existing material ranker supplies optional similarity suggestions. No new asset database, graph service, authored relationship duplication or automatic archive loading. A render dependency's graph endpoint is the canonical current catalog owner for navigation only; its source archive/member is recorded separately, so a bundled runtime reference is never silently replaced by the neighbor's archive. Historical or missing pins are unresolved nodes; hidden components may be displayed but cannot be opened through the graph.

The view is bounded to 32 nodes (core limit 40), one or two static hops and 160 displayed edges; dynamic evaluation is focus-local, sampled to eight matches per status/query and up to eight reverse offers. Full query counts may overlap; this is a neighborhood preview, not a complete global topology. Nodes are re-centered through click/keyboard, with back/forward history, zoom/pan, filters and an accessible list. The evidence panel distinguishes semantic declarations, representations, direct render dependencies, derived matches, incomplete/contradicted evidence and similarity. No graph link authorizes attachment, download or gameplay. Native browser qualification covers real published fern/HUD metadata, keyboard navigation, filters, exact preview navigation, no neighbor ZIP fetch during graph traversal and mobile bounds. Legacy entries without exact published ownership remain available through the normal browser; no artificial graph edges are invented.

## Current implementation roadmap: platform alignment (2026-11-30)

This updates execution order, not the manifest or rules authority above.
Use [organization ADR 001](https://github.com/Superior-MI-Labs/.github/blob/main/docs/architecture/ADR-001-platform-capabilities.md)
and [coordination #2](https://github.com/Superior-MI-Labs/.github/issues/2) for
cross-project dependencies; [Atlas #53](https://github.com/Superior-MI-Labs/Superior-MI-Icon-Atlas/issues/53)
tracks implementation. Live repository evidence supersedes older continuity
snapshots.

| Milestone | Status and exit gate |
|---|---|
| Qualified unified workspace | PR #69 includes #63–68 by ancestry; exact head 43bed2276ef7a1a63d563b047d3463d382120f94, CI 46379195974 success; merged at 9dd5c6ed0fac3c9199c1018db088b6881e28d8ba. Publication must separately pass retained-archive and hosted-byte verification. |
| Public discovery / agent parity | Existing four bounded operations, exact catalog and archive provenance, shared parity fixture. Plugin/Worlds consume pinned qualified source and the same catalog bytes; compare exact positive/negative cases. Plugin owner controls tool exposure. Public lookup does not need extension or a cloud account resource. |
| Creator usability and content quality | Verify deployed workspace manually, refine composition/editing and inspect actual assets; expand metadata only from qualified examples. Preserve local bag privacy and existing asset QA. |
| Worlds and Tabletop pilots | Worlds owns scene, geometry, revisions and transactions; Tabletop owns rules/instances. Prove exact pinned material/state/assembly and equipment/recipe definitions through real downstream tests. No duplicated catalog, renderer or gameplay runtime. |
| Account-owned collections | Design a small collection of immutable resource references only after Hub/account isolation and reviewed application authorization; revision-bound proposal/commit, no private upload or implicit sync. No new central database or service required. |
| Local AI workspace | Wait for independent device proof, real authenticated gateway echo, local grant, revocation/cancellation and reviewed structured document exchange. First use explicit bounded proposal against current Builder revision; no automatic edits or private My Bag export. |
| Broader asset semantics | Continue existing typed concept/functional/spatial pilots with host qualification, and governed content production. Avoid speculative migration and unsupported host behavior. |

Reviewed interoperability baseline: OpenAI-Plugin main
c65b7c7d8a98eb4e78036623ef7d28d5ca09c8a0 (hosted diagnostic works; hosted
Nexus not exposed in the observed session); Browser-Extension main
0939c7364b8fc9b5fe9936200c1adf4a088d93f1 (v0.4.13 local workspace);
Atlas Worlds main a600f3a2042614d6f6cd0231d63f2931877dbf41 (creator workflow).
Both connected MCP diagnostics reported browserBridge not-connected.
Review live owners again before modifying any cross-project contract.

## Superior MI Atlas — character and narrative pilot

The operator-approved broader product direction is **Superior MI Atlas**.
Repository, site, package and asset IDs stay stable until an explicit migration
is qualified. Prefer independently identified, typed personality/dialogue
profiles linked to a canonical concept, over a monolithic character manifest,
duplicated host content catalog or arbitrary behavior scripts. The first
bounded candidate uses the [narrative profile contract](FORMAT-API.md#character-narrative-profiles--initial-bounded-slice),
existing ZIP validation, collection resolver, private bag lifecycle and selected
export. The existing robot actor is used only as a private qualification
fixture; no new art or public pack approval.

Host applications choose placement, character instance state, conversation
progress and permissions. The pure dialogue preview merely selects authored
lines; personality is descriptive, not a rules engine or AI authorization.
Consolidate the first consuming host's existing acyclic dialogue semantics with
this operation once cross-project qualification passes. Human editors and AI
adapters must consume the same contract. Do not add application-specific
financial awards or live state to portable content. Next: qualify actual
character preview and a line/choice editor, then reuse the same pipeline in a
second consumer before generalizing content-only archives.
