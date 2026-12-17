# Visual Atlas manifest/API contract — authoring guide

This is a **data contract**, not a network service or executable scripting API. An application loads a ZIP and resolves asset IDs through its manifests. The builder runs in the browser without sending private files to Superior MI Labs.

## Packaging

```text
collection.json                     # optional: for several manifests
packs/robot/manifest.json          # smi-visual-pack/1
packs/robot/textures/body.png      # paths relative to that pack manifest
packs/gui/manifest.json            # another pack in same bag
packs/gui/textures/controls.png
```

One-manifest ZIPs can simply contain `manifest.json` and `textures/...`. Each pack must declare `schema`, `pack_id`, `version`, `textures` and `assets`. A collection index can declare `collection_id`, `name`, `packs[].manifest`, and a default `entry_asset`. Do not duplicate or rename IDs across manifests. The index enumerates actual manifests; paths must be safe and relative. Use the [collection schema](../schemas/smi-visual-collection-v1.schema.json) and [pack schema](../schemas/smi-visual-pack-v1.schema.json) instead of inventing fields.

## Fundamental asset kinds

- **region:** points to an exact `[x, y, width, height]` rectangle and texture ID. Optional logical size, pivot and nine-slice margins. This is also the correct representation for one cell of a grid.
- **sequence:** list of asset/frame references, `default_fps`, `playback` and optional per-frame `duration_ms`. Frame count is derived from `frames`; name and tags describe the animation.
- **composition:** ordered layers referencing assets, typed inputs, optional animated property tracks, slots and presets. Can compose static and animated sources.
- **state_set:** maps state names (e.g. idle/walk/hurt, hover/pressed, on/off) to asset IDs, with a default state.

**Animation frame trim and pivots:** For new trimmed character regions, declare both `logical_size_px: [W,H]` and `trim_offset_px: [left,top]`; the region `rect_px` measures the actual cropped pixels. The shared renderer restores the crop to the full logical canvas when `trim_offset_px` is present, including when scaled. `pivot: [x_fraction,y_fraction]` is measured on that **logical canvas**, not the trim rectangle; use `drawAssetAtPivot` to draw at a world-space anchor such as grounded feet. Existing `logical_size_px` regions **without** `trim_offset_px` preserve their legacy full-rectangle rendering, so older packs do not shift. Do not combine trimmed regions with nine-slice art. The pack validator rejects missing logical canvases and out-of-bounds trims. Sequence frames should share a common logical canvas; the optional pivot drawing method resolves pivots per selected frame. This rendering support is not a state machine, engine physics or hitbox integration.

**Adaptive repeated indicators:** A `composition` may use one `layer.repeat` pointing to a real `state_set`. This keeps existing `region`, `state_set`, `composition`, and `sequence` kinds unchanged. Declare numeric `value`, `max`, and `columns` inputs; `max` is the number of indicators (e.g. hearts), `columns` is the wrap width, and `value` is the underlying charge/quarter-health count. `levels` maps each integer quantum, from empty to full, to an actual state key. `gap_px` is the horizontal/vertical spacing. The shared renderer computes a natural width and height from the selected values instead of scaling a 1-heart layout into a 20-heart canvas. Limit count and columns to the declared numeric range; the validator requires integer steps and sufficiently large maximum `value`. Example:

```json
{
  "id": "icons", "asset": "example.heart.states",
  "repeat": {
    "count_input": "max", "value_input": "value", "columns_input": "columns",
    "levels": ["empty", "quarter", "half", "three_quarter", "full"],
    "gap_px": [2, 6]
  }
}
```

With `max=20, columns=10, value=63`, this renders 20 hearts in two rows, with 15 full hearts, one three-quarter heart and four empty hearts. This is an additive schema feature; older imports and static compositions remain compatible. The builder and public viewer use a draggable numeric slider (with an explicit value readout) for numeric compositions. Discrete state sets expose synchronized dropdown and step-slider controls; they are not falsely advertised as continuously clipped artwork.

**Interactions:** optional `behavior` declares a role, named events, safe set/toggle/emit operations and typed outputs. Host applications own real mouse/keyboard/game input. No arbitrary JS or code is executed from uploaded packs.

**Slots/presets:** optional versioned interface definitions and explicit compatible options permit a composition to swap a fluid fill, equipment layer or stateful animation, without relying on fuzzy tags. A matching interface declaration is necessary but cannot prove artistic alignment by itself. Presets choose only declared slot options and typed input values.

## Searching and discovery

Search metadata is attached to authored asset records: `id`, `name`, `description`, `tags`, `subjects`, and optional style/license. Use words **grounded in visible content and intended behavior**, not invented keyword stuffing. Root/sheet icon manifests stay authoritative; site search and export indexes are derived. IDs must be stable even after repacking textures.

## Request-specific acceptance tests

The AI writes a small **separate** `smi-ai-acceptance/1` JSON describing what the user requested. The local runner can prove that an asset has the right kind, animation length, distinct frame images, named states, preset slot selections, declared inputs, and meaningful tags. See [`examples/acceptance/character.json`](https://github.com/Superior-MI-Labs/Superior-MI-Icon-Atlas/blob/main/examples/acceptance/character.json) and [`examples/acceptance/potion.json`](https://github.com/Superior-MI-Labs/Superior-MI-Icon-Atlas/blob/main/examples/acceptance/potion.json).

```bash
python3 tools/ai_acceptance.py OUTPUT.zip --acceptance MY-ACCEPTANCE.json --out qa/acceptance
```

This machine gate **cannot** certify correct creative meaning or design aesthetics. Inspect contact sheets and live previews as required in the release checklist.

## Existing public icon CLI

In a full repository checkout, the bundled resolver supports stable icon IDs and curated search terms:

```bash
python3 atlasctl.py search flame
python3 atlasctl.py search picture --status reviewed
python3 atlasctl.py info icons.candidate.programming.r04i19
python3 atlasctl.py crop icons.candidate.programming.r04i19 --out flame.png
```

Browser packs use `id`, human-readable `name`, `tags`, `subjects`, styles and asset-kind facets; generated discovery data is **derived from the source manifests**. Do not edit the generated search index instead of a manifest.

## Rendering and export

Manifests define the geometry, defaults, frames, state mapping, layer order and compatible choices; host applications decide how to draw and respond to events. Source pixels are separate from generated previews. Export must carry the transitive dependencies and all chosen options, along with license/attribution notices.

**Important limitations:** v1 uses supported Canvas 2D properties only. Don't require code execution, unknown shaders, rotated packing or unsupported blend/easing behavior from this format. See [examples by task](INDEX.md) and run [release QA](RELEASE-CHECKLIST.md).

### Non-unit numeric interaction values (important)

The creator may specify a number input with `min:0, max:100` or `min:40, max:60`. The manifest stores native values and outputs (e.g. 72%, 50°C). Preview clipping and position bindings convert those values to a unit fraction using `(value-min)/(max-min)`. Never feed 72 directly to a renderer that expects a 0..1 fraction. Check min / mid / max **visually**, including layer occlusion. Invalid numeric range (max <= min) is not a working contract.

For production GUI controls with numeric output, the additional required [visual geometry and range acceptance rules](gui/VALUE-GEOMETRY.md) cover low-end visibility, actual pixel extent, thumb-trail alignment and SVG aspect correctness.

## Direct manipulation and state audition (shared renderer)

In the public asset inspector and private Builder, `behavior.role: "slider"` with
an event assigning `source: "event.value"` can be dragged directly on
the rendered preview when a layer declares `position_from_input` for that input.
The hit range comes from the authored travel endpoints, layer offset and thumb
dimensions. Mouse and touch use pointer capture; updates run through the
same typed interaction dispatcher and input reconciler as the ordinary sliders.
A `button` or `toggle` with an `activate` event can be clicked on its preview.

The Builder also offers **Test drive** on `state_set` assets and actor compositions
whose enum input is bound through `state_from_input`. Focus the stage, use
left/right (or A/D) to audition previous/next states, Space to reset, or a
connected controller's D-pad/A button. This is **state preview navigation**,
not a gameplay movement, input-binding or combat engine. The editor's transport
keys are not persisted as gameplay behavior. All states and input choices
still originate from the canonical manifest.

## Game-neutral preview control profiles

An optional `preview_profiles` array lives at the pack root. Each entry has
`schema: "smi-preview-controls/1"`, a stable profile ID and an `asset` reference.
It maps **logical action names** to existing state keys (`state_set`) or authored
`behavior.on` events (compositions), and independently maps keyboard codes and
Gamepad API button indices to those actions. No copy of animation frames, states
or renderer logic is permitted. One asset can have many profiles, and each
profile can use different controls without redefining its artwork.

A `hold` action stays active until released. On release, the most recently
pressed remaining hold action resumes; otherwise the declared `neutral`
target applies. A `tap` triggers once per key/button press and does not invent
an end-of-animation transition. Physical keyboard repeats are ignored.
Input is captured only while the Builder preview stage has focus. This is a
**visual audition**, not a physics, collision, movement, frame-advantage or
combat engine. Host applications own their own full gameplay runtime.

See [Preview input profiles](animations/PREVIEW-CONTROLS.md) for examples and
[the robot reference pack](https://github.com/Superior-MI-Labs/Superior-MI-Icon-Atlas/blob/main/examples/character-animations/manifest.json).

## Stat/action previews (canonical extension)

Optional pack-level `stat_profiles` use `smi-stat-profile/1`, referencing an existing
composition. They define bounded numeric stats, atomic resource costs, signed
stat deltas and optional events referencing its existing `behavior.on`.
Stat-to-input bindings project simulation values into existing authored visual
inputs. Denied costs change nothing and emit nothing. The Builder's Stat & action
lab lets creators interact with those values and immediately preview the HUD or
animation through the shared renderer. Simulation values are temporary;
export preserves definitions. [Full stat profile guide](STATS-ACTIONS.md).

The same stat profile also supports optional `derived` linear formulas and
`effects` with timed additive/multiplicative modifiers. Simulated time advances
only through explicit bounded steps, and derived values are never written into
base stats. See [stat and action examples](STATS-ACTIONS.md).

## Playable showcases in the public asset browser

Published `smi-visual-collection/1` indexes may declare optional
`showcases`, each referencing an asset already owned by that collection:

```json
"showcases": [{
  "asset": "example.character.states",
  "page": "example-playground.html",
  "label": "Play interactive prototype",
  "keywords": ["playable", "interactive", "demo"]
}]
```

The site builder verifies that the target asset belongs to the published
collection and the named local HTML page was generated. It projects this
metadata onto the **existing** asset record in `public-catalog.json`, rather
than creating a fake asset, copying artwork, or maintaining another search
database. Search and the Playable Demos filter find the linked asset; its card
and inspector expose direct play links. Future showcases use the same optional
contract and keep the normal published/rights/visual-QA gates.

### Source-owned portable bundles
The repository publication record may list `includes` of distinct directly authored published collections. Build output expands the local collection index and packages included manifests, textures and notices under `packs/<source>/`. The authored bundle owns only its new composition IDs; included assets remain cataloged once under their original collections. Runtime ZIPs use the unchanged `smi-visual-collection/1` format and resolve offline. Import the complete bundle as one Builder bag. Identical overlapping individual ZIPs may also coexist under the shared-import contract below; conflicting revisions are rejected. The public browser keeps each ZIP's renderer and assets in its own context.

### Shared imports and portable selection
Identical overlapping ZIP assets may coexist in My Bag. The Builder compares authored asset definitions and interface contracts, verifies overlapping texture bytes, and rejects incompatible IDs without replacing existing definitions. Removing a bag preserves assets still owned by another bag. Individual exports include an explicit entry asset, referenced profiles and original source notices when present. Static public detail previews repaint only when inputs change; animated dependencies still update while playing.

Resource HUD variants use existing slot interfaces and presets, not a new theme engine. The Royal Forge Adventurer exposes Royal, Runic, Iron, Verdant and Arcane meter skins; individual resource bars can also be mixed. The complete gameplay HUD includes Exploration, Combat and Low resources preview presets. These are authored visual/input examples, not a game-state controller. A bundle deliberately includes the full reusable source collections; selected-asset ZIP exports provide the smaller dependency-closure alternative. Registry mutations are serialized so imports and removals cannot race.

### Optional spatial asset profile
Asset-level `spatial` declares suggested `height_ft`, optional equally spaced `views` (`elevation_deg`, `assets`: 4/6/8 IDs starting with the root ID), and optional `wind` (`bend`, `reference_speed_ft_s`, increasing `states` thresholds). It is descriptive, not simulation. The versioned schema and shared slot/dependency validator check references and matching state/interaction contracts. Selected exports retain alternative views. See [world asset recipe](world/README.md). Hosts that do not implement the profile can still render the normal root asset.

Optional collection/asset `classification` is discovery-only metadata. See [browse taxonomy](BROWSE-TAXONOMY.md); it does not change runtime rendering or compatibility.

### Optional concept definitions (first content milestone)

Pack-level `concepts` are linked by the existing asset `concept_id`. They contain optional SI physical properties and typed, versioned ruleset defaults. Older unresolved concept IDs remain valid discovery hints. See [universal content architecture](UNIVERSAL-CONTENT.md) for the implemented subset and the remaining roadmap. No gameplay execution, cross-archive graph or geometry support is implied by this metadata. The optional host-selected typed registry is described below.

### Typed ruleset registry and contributor resolution

The optional `proportion` concept value specifies `fraction`, named `basis`, `rounding`, `unit` and optional `cap`. See [ruleset registry and source selection](RULESET-RESOLUTION.md). `resolveContributors` is an explicit, pure host-facing planner; it does not execute gameplay or silently combine overlapping values. The core registry is published at `rulesets/smi-core-v1.json`.

### Optional concept graph and state projection

See [content graph and state projection](CONTENT-GRAPH.md) for optional `capabilities`, `relationships`, `state_axes` and per-asset `representation` metadata. Semantic edges never extend render dependency closure automatically.

### Optional concept action definitions

See [declarative concept actions](CONCEPT-ACTIONS.md). The pure action planner resolves data, not gameplay state or permissions.

## Character narrative profiles — initial bounded slice

Optional pack-level `narrative_profiles` contains independently identified
`smi-personality-profile/1` and `smi-dialogue-profile/1` definitions. A concept
may reference one personality and up to sixteen dialogues. References resolve
by profile ID inside the same **resolved archive**, not by name, path, network
URL or another imported bag. Different concepts may share a profile. The
owning archive's version and exact digest pin authored revisions; profile IDs
are not host instance IDs. Existing visual-only packs are unchanged.

Example (excerpt from one pack; normal textures, assets linked to the concept,
and other required fields are omitted):

```json
{
  "concepts": [{
    "schema": "smi-concept/1",
    "id": "example.character.beacon",
    "name": "Beacon",
    "license": "CC0-1.0",
    "narrative": {
      "personality": "example.personality.guide",
      "dialogues": ["example.dialogue.greeting"]
    }
  }],
  "narrative_profiles": [{
    "schema": "smi-personality-profile/1",
    "id": "example.personality.guide",
    "name": "Helpful guide",
    "license": "CC0-1.0",
    "traits": ["curious", "patient"],
    "motivation": "Help visitors explore safely.",
    "speaking_style": "Short, friendly explanations."
  }, {
    "schema": "smi-dialogue-profile/1",
    "id": "example.dialogue.greeting",
    "name": "Greeting",
    "license": "CC0-1.0",
    "entry": "hello",
    "lines": [
      {"id":"hello","text":"Welcome!","choices":[{"label":"Thanks","next":"bye"}]},
      {"id":"bye","text":"Safe travels.","choices":[]}
    ]
  }]
}
```

These are strict typed data, not executable expressions or model prompts.
Personality is descriptive only (one to sixteen nonblank unique traits plus
optional text). Dialogue uses one entry, up to 64 reachable lines and eight
choices per line. Choice targets must exist; choice labels within a line and
line IDs must be unique; cycles reject. Up to 128 profiles per resolved archive;
all must be referenced by a declared concept, and references must match the
profile kind. JSON Schema checks shape, Python ZIP validation and the JS
collection resolver check graph/reference invariants. Use
`VisualAtlasCollections.previewDialogue(profile, choiceIndexes)` to preview
a copied line/history and terminal status; it cannot mutate a host or grant
anything. An empty choice list restarts the preview.

The canonical private Builder and public selection export carry only profiles
referenced by the exported concepts, preserve source notices and profile
licenses, and reject missing references. Narrative data remains in the exact
archive; no public catalog metadata projection or remote resolver is added.
The initial proof is character-linked content, so the existing rule that
declared concepts have associated visual assets still applies. Independently
packaged narrative-only content, cross-archive profile resolution, localization,
conditions, voice, rules and AI-generated conversation are future work. No
visual dialogue editor, conversational AI, host state, inventory or economy
authority is implied by these schemas.
