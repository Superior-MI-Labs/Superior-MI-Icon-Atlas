# Public catalog tools

Atlas owns its generated public catalog and existing search, compatibility and
relationship engines. The read-only `tools/public-catalog.cjs` adapter exposes
them to Node 22+ consumers without a second catalog, network server or browser
dependency.

```js
const {readFileSync}=require('node:fs');
const {createPublicCatalog}=require('./tools/public-catalog.cjs');
const atlas=createPublicCatalog(readFileSync('site/public-catalog.json'),{
  expectedCatalogSha256:process.env.SMI_ATLAS_CATALOG_SHA256
});
const found=atlas.search({query:'mana',scope:'all',limit:12});
const ref=found.items[0].ref;
const info=atlas.inspect(ref);
const matches=atlas.compatibility({direction:'subject',ref,limit:6});
const graph=atlas.relationships({ref,depth:1,limit:16});
```

The host/operator supplies trusted generated public catalog bytes (32 MiB max).
For a pinned integration, require `expectedCatalogSha256` in host configuration,
obtained from the qualified publication workflow, not from the downloaded
catalog or model arguments. A missing/invalid configured digest or a mismatch
fails before parsing or building indexes. The optional unpinned constructor
remains available for existing local trusted build consumers; it does not prove
publication identity. The fixture generator always requires a trusted expected
digest. The adapter performs no filesystem reads, network fetches, writes or
uploads.
Every response includes the SHA-256 of the exact catalog snapshot and contract
`smi-public-catalog-tools/1`. Asset/concept references require current exact
archive SHA-256. Archive paths reuse the existing ZIP locator; a digest is not
proof of a download or host qualification. Consumers must verify actual bytes
and manifest membership before rendering or saving. Historical resolution uses
the existing ZIP core, not this current-catalog metadata interface.

## Reviewed capabilities

- search: required nonblank query, up to 256 characters, limit 1–30, optional
  scope (all/standalone/components), kind, pack, style, capability, interface,
  category_path. No legacy/hidden results.
- inspect: exact kind/id/archive_sha256 reference. Public descriptive metadata.
- compatibility: exact subject or authored offer reference, direction, optional
  role, reverse target kind, limit 1–12 per group. No guessed host context.
- relationships: exact focus, depth 1–2, limit 2–24, optional existing graph
  edge types. Hidden and unresolved graph dependencies are descriptive only.
  They are not valid inspection targets.

Results are bounded to 256 KiB and cloned. Unexpected inputs reject rather than
becoming arbitrary commands. No private My Bag, mutable Builder workspace,
execution, publication, credentials or browser permissions are exposed.

## Superior MI Plugin coordination

The plugin should pin a reviewed Atlas revision and expose individually reviewed
MCP tools with explicit schemas for the four read-only operations above.
The host chooses the trusted catalog source and controls refresh. Do not accept
model-supplied paths or URLs, or expose an arbitrary command dispatcher. The
Browser Extension is not needed for public lookup. A later authorized local
workspace integration should use the existing Builder contracts, extension
endpoint approval and authenticated gateway; no new bridge in Atlas.

Qualification: `bash RUN-ALL.sh` builds the actual catalog then executes
`tests/public-catalog-adapter.cjs`. The independent Superior MI Hosted Plugin
qualified actual authenticated search and inspect at release #17, catalog
SHA-256 a85c74b3a22a4c435c9362e184c3bf8b71524a05b87d7bda639af158a205cb07.
Plugin #18 qualified and deployed semantic projections; direct ChatGPT calls to
those newly registered tools still require refreshed client metadata. Atlas
itself remains a static catalog and canonical source adapter, not an MCP server.

## Cross-project parity fixture

See the organization [ADR 001](https://github.com/Superior-MI-Labs/.github/blob/main/docs/architecture/ADR-001-platform-capabilities.md)
and [coordination issue](https://github.com/Superior-MI-Labs/.github/issues/2).
The public route needs no account-owned resource, local device or extension.
Use the exact catalog SHA-256 recorded by the retention/publication workflow;
download the official catalog independently and compare before generating evidence:

```sh
node tools/public-catalog-fixture.cjs public-catalog.json EXPECTED_SHA256 > atlas-parity.json
```

The fixture contains fourteen positive request/output pairs plus negative cases:
the original six HUD and fern cases, plus named search/inspect pairs for the
four real woodland/inn subjects (meadow grass, forest trail, broadleaf tree and
weathered chest). The original named cases and schema remain unchanged.
The pilot anchors identify test subjects only; all pins, scale, coverage, rights
and seam-screening metadata come from the actual catalog. No scene, binding
registry, second asset catalog or assertion of visual seam approval is added. The catalog digest is a snapshot revision; each
asset reference carries its own immutable archive digest. Consumers compare
canonical results from the same bytes rather than assuming stable query results
across publications. The fixture is test evidence, not a general operation
dispatcher, permission grant or new public wire schema. The host controls
trusted source acquisition; the script does not fetch network data. For
Worlds, verify archive bytes and member identity independently before
instantiating or saving an asset. Do not substitute the catalog digest for an
archive pin. For the proposed shared resource envelope, map application=atlas,
location=public and the app-owned reference/revision without changing IDs;
the organization envelope remains a draft, not an implemented wire protocol.

## Verified publication evidence

The read-only Pages verification job writes the exact hosted catalog bytes to
its temporary directory only after the catalog and sampled immutable ZIPs
pass their existing verification gates. The same fixture generator consumes
those bytes with the expected SHA-256. The workflow attaches
`atlas-public-interoperability-evidence` (the parity JSON only) to its run for
30 days. This is generated test evidence tied to one catalog revision, not a
new public asset registry or a stable network endpoint. A failed fixture
generation fails qualification. No credentials, private archives or workspace
data enter the fixture.

The consumer-reference regression in `tests/public-consumer-reference.cjs`
uses the actual built catalog, public adapter and the same ZIP/collection core
that Atlas Worlds vendors. It verifies exact material and authored sprite
references, checks real archive members, and rejects missing members,
mismatched bytes and unsupported state-set placement assumptions. It is an
upstream contract test, not a claim that Worlds itself passed new UI tests.
The same named pilot subjects are resolved through real ZIP membership checks.
The receiving Worlds application still owns binding admission, physical-unit
conversion, material-layer weights, visual acceptance, and scene mutations.
A `review-required` seam screen is not a repeatability pass.

For host refresh, construct a new pinned adapter using the newly approved digest
before replacing the current instance. If initialization fails, report the
requested revision unavailable; do not describe an older loaded snapshot as
current or silently fall back to local/private resources. Individual calls
continue to return the exact loaded catalog digest and archive references.
This is host-side admission, not a fifth public operation or a new permission.

## Node module boundary

Keep the Atlas root `package.json` with its explicit `type: commonjs` when
using a reviewed source checkout inside an ES-module host. The shared browser
cores intentionally use a dual browser/CommonJS wrapper. Without an explicit
package boundary, a parent host's `type: module` can make Node interpret those
same `.js` files as ES modules, leaving the adapter without its exported
resolver functions. The root package has no dependencies or build step. Import
the `.cjs` adapter's default export in ESM hosts; do not rewrite the browser
cores or modify global module loading. The nested-host regression exercises
actual public catalog search, inspect, compatibility and relationships.
