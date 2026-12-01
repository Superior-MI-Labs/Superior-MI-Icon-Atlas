"""Check exact qualified catalog and representative immutable ZIPs on official Pages."""
from __future__ import annotations

import argparse
import hashlib
import json
import time
from pathlib import Path

from tools.retain_archives import HEX, MAX_CATALOG, MAX_ZIP, approved_packs, fetch_live


def digest(data):
    return hashlib.sha256(data).hexdigest()


def select_samples(catalog, packs, requested=()):
    by_id = {}
    for pack, path in packs:
        ident = pack.get('id')
        if not isinstance(ident, str) or not ident or ident in by_id:
            raise ValueError('Invalid or duplicate published collection ID')
        if pack.get('immutable_zip') != path:
            raise ValueError('Missing exact immutable locator: ' + ident)
        by_id[ident] = (pack, path)
    if not by_id:
        raise ValueError('No approved immutable archives')
    if len(requested) > 4 or len(set(requested)) != len(requested):
        raise ValueError('Select at most four distinct collections')
    if any(ident not in by_id for ident in requested):
        raise ValueError('Requested sample is not a published collection')
    if requested:
        order = list(requested)
        limit = len(order)
    else:
        # Prefer coverage of a surface-material collection and an authored
        # concept collection when present; deterministic fallbacks otherwise.
        materials = {a.get('pack') for a in catalog['assets']
                     if a.get('material')}
        concepts = {c.get('pack') for c in catalog.get('concepts', [])}
        ids = sorted(by_id)
        order = ([i for i in ids if i in materials][:1]
                 + [i for i in ids if i in concepts]
                 + ids[:1] + ids[::-1])
        limit = 2
    result = []
    seen = set()
    for ident in order:
        pack, path = by_id[ident]
        if path not in seen:
            result.append((pack, path))
            seen.add(path)
        if len(result) == limit:
            break
    return result


def verify_once(expected, *, fetch=fetch_live, sample_packs=(), catalog_out=None):
    data = fetch('public-catalog.json', MAX_CATALOG)
    if not 0 < len(data) <= MAX_CATALOG or digest(data) != expected:
        raise ValueError('Hosted catalog SHA-256 does not match qualified artifact')
    catalog_bytes = data
    catalog = json.loads(catalog_bytes)
    if not isinstance(catalog, dict):
        raise ValueError('Invalid hosted catalog object')
    assets = catalog.get('assets')
    concepts = catalog.get('concepts', [])
    if not isinstance(assets, list) or not assets or not isinstance(concepts, list):
        raise ValueError('Invalid hosted asset/concept lists')
    if any(not isinstance(a, dict) or not isinstance(a.get('id'), str) for a in assets):
        raise ValueError('Invalid hosted asset identity')
    if any(not isinstance(c, dict) for c in concepts):
        raise ValueError('Invalid hosted concept')
    ids = {a['id'] for a in assets}
    if len(ids) != len(assets):
        raise ValueError('Duplicate hosted asset identity')
    packs = list(approved_packs(catalog))
    samples = select_samples(catalog, packs, sample_packs)
    checked = []
    for pack, path in samples:
        data = fetch(path, MAX_ZIP)
        if not 0 < len(data) <= MAX_ZIP or digest(data) != pack['archive_sha256']:
            raise ValueError('Hosted immutable archive SHA-256 mismatch: ' + pack['id'])
        checked.append({'pack': pack['id'], 'sha256': pack['archive_sha256'],
                        'path': path, 'bytes': len(data)})
    if catalog_out is not None:
        Path(catalog_out).write_bytes(catalog_bytes)
    return {'catalog_sha256': expected, 'distinct_assets': len(ids),
            'approved_archives': len(packs), 'verified_archives': checked}


def verify(expected, *, fetch=fetch_live, sample_packs=(), attempts=3, sleep=time.sleep, catalog_out=None):
    if not isinstance(expected, str) or not HEX.fullmatch(expected):
        raise ValueError('Expected exact qualified catalog SHA-256 is required')
    if not 1 <= attempts <= 3:
        raise ValueError('Verification attempts must be between 1 and 3')
    for attempt in range(1, attempts + 1):
        try:
            return verify_once(expected, fetch=fetch, sample_packs=sample_packs, catalog_out=catalog_out)
        except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
            if attempt == attempts:
                raise
            print(f'Hosted verification attempt {attempt} failed: {exc}', flush=True)
            sleep(10 * attempt)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--expected-sha256', required=True)
    parser.add_argument('--sample-pack', action='append', default=[])
    parser.add_argument('--catalog-out', type=Path, help='Write exact public catalog bytes only after all verification checks pass')
    args = parser.parse_args()
    try:
        report = verify(args.expected_sha256, sample_packs=args.sample_pack, catalog_out=args.catalog_out)
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        parser.exit(1, f'FAIL: hosted verification: {exc}\n')
    print('PASS: exact hosted catalog and sampled immutable ZIPs')
    print(json.dumps(report, indent=2, sort_keys=True))


if __name__ == '__main__':
    main()
