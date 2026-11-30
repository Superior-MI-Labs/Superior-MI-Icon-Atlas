# Public catalog tools (Node integration candidate)

Atlas owns its generated public catalog and existing search, compatibility and
relationship engines. The read-only `tools/public-catalog.cjs` adapter exposes
them to Node 22+ consumers without a second catalog, network server or browser
dependency.

```js
const {readFileSync}=require('node:fs');
const {createPublicCatalog}=require('./tools/public-catalog.cjs');
const atlas=createPublicCatalog(readFileSync('site/public-catalog.json'));
const found=atlas.search({query:'mana',scope:'all',limit:12});
const ref=found.items[0].ref;
const info=atlas.inspect(ref);
const matches=atlas.compatibility({direction:'subject',ref,limit:6});
const graph=atlas.relationships({ref,depth:1,limit:16});
```

The host/operator supplies trusted generated public catalog bytes (32 MiB max).
The adapter performs no filesystem reads, network fetches, writes or uploads.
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
`tests/public-catalog-adapter.cjs`. This is an integration candidate, not an
installed ChatGPT plugin, live MCP server or deployed network endpoint.
