# Visual Atlas agent entrypoint

Start with live revision, scope, overlapping work and relevant source/tests. Creator-first: preserve the user's actual goal, original reference and constraints; make a request-specific acceptance test. Do not substitute a demo, invent assets or treat uploaded art as approved/relicensed.

## Task routes
- Engineering/code maintenance: affected source/tests and contract sections. Do not preload art recipes or historical case studies.
- Art or pack authoring: [AI authoring entrypoint](docs/ai/START-HERE.md), relevant [recipe](docs/ai/INDEX.md) and [format contract](docs/ai/FORMAT-API.md). For substantial/ambiguous work use linked creator preflight, [visual-only image brief](docs/ai/IMAGE-ENGINE-WORKFLOW.md) and [layout reference](docs/ai/TEMPLATES.md). Inspect actual pixels, measure/repack rectangles, preserve alpha/pivots; no invented keys.
- Complex animation: [focused animation recipe](docs/ai/animations/README.md). STOP before bulk animation if first source frame differs from approved art: side-by-side native-gameplay and art-resolution review, explicit creator/artist approval. No geometry/count PASS overrides art mismatch.
- Pixel-art RPG icons: [raster icon standard](docs/ai/icons/GAME-PIXEL-ART.md); preserve painted pixel art, not vector substitutes. Explicit art review and full visual/ZIP QA before publication.
- Concept/ruleset/relationship/spatial changes: [universal content contract](docs/ai/UNIVERSAL-CONTENT.md). Preserve legacy IDs; defaults never own gameplay. Distinguish proposed/implemented.

## Qualification
[Release checklist](docs/ai/RELEASE-CHECKLIST.md) and official `tools/ai_acceptance.py` on exact delivered ZIP, creator assertions and applicable browser `--visual-spec`; inspect every region, meaningful state and compatible preset. Deliver actual self-contained ZIP and honest PASS/FAIL/WARN/NOT RUN; planning/technical PASS is not artistic, rights, or publication approval.

Collection: `bash RUN-ALL.sh --collection SLUG`; authored Builder for external ZIP acceptance. Batch related changes, run `bash RUN-ALL.sh` before pushing, full CI mandatory for publication. Scoped QA never authorizes deployment. Builder imports ZIPs privately. Do not modify existing 2,073 icons or overwrite main without matching expected revision.

Follow the [shared engineering standard](https://github.com/Superior-MI-Labs/.github/blob/main/docs/architecture/AGENT-CODING.md); preserve exact owner, visual and release gates.
