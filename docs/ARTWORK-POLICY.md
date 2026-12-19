# Artwork release policy

- Candidate sheets do not become verified semantic icons merely by occupying a cell.
- Every icon requires a semantic naming pass; keep stable grid IDs for the review stage.
- White RGBA transparent source, optional separate solid black outline, independent tint alpha.
- Occupancy target: artwork within 4–6 px of at least one cell edge; never let strokes bleed into adjacent cells.
- Do not import Material Design or Font Awesome artwork into the clean track without explicit source/rights review.
- Approved assets can later receive canonical semantic IDs with explicit migrations/aliases; no speculative renames.

## Public vs restricted artwork

- Public Atlas (including every public Git branch, PR, ZIP, texture, preview, catalog, retained archive and source tree) is for artwork authorized for public distribution. Unlisted or unpublished is not private. Never commit restricted assets to it.
- Hold artwork containing or closely resembling a third-party brand, logo, distinctive product, copyrighted character or franchise design until review establishes applicable rights, including any necessary permission for Superior MI's own storage and distribution. A brand name alone is not a clearance determination. Generated artwork and technical QA do not establish rights.
- Record unresolved release holds in `publications.json` (public source paths and known held asset ID prefixes). The inventory/build gate rejects matching source even if unlisted. A gate detects known entries, not all infringement, and runs too late to prevent disclosure through a public push: inspect assets before committing or pushing.
- Generic replacements must physically omit the restricted pixels from every distributed texture, not merely hide manifest entries or remove picker options. Preserve restricted originals outside public Git, with no public URL or export.
- Future private brand asset access requires independently verified organization identity **and authorization to use that brand for the requested purpose and territory**; name matching or account ownership alone is insufficient. Keep private files behind authenticated, organization-scoped server-side authorization at discovery, fetch, template creation, rendering and publication. Scope rights by brand, location, relevant uses and expiry/revocation; no automatic cross-organization grants.
- Confirm platform rights to host or supply any pre-stocked branded artwork separately from a merchant's authority to advertise. Rights warranties, a reporting/takedown process, and counsel-reviewed terms are additional safeguards, not substitutes for permission or immunity.
- A legitimate merchant coupon is an independently authorized offer from the merchant; an illustration is not an offer, redemption promise, sponsorship, or verified merchant registration.
