"""No-network tests for exact publication verification and fail-closed behavior."""
import hashlib
import json
import subprocess
from tempfile import TemporaryDirectory
import unittest
from pathlib import Path

from tools.retain_archives import archive_path, MAX_CATALOG, MAX_ZIP
from tools.verify_deployed import verify


def sha(data):
    return hashlib.sha256(data).hexdigest()


class HostedVerificationTests(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.waits = []
        self.catalog = {'schema': 'smi-public-catalog/1', 'assets': [
            {'id': 'material.a', 'pack': 'surface', 'material': {'channels': {}}},
            {'id': 'visual.a', 'pack': 'concept'},
            {'id': 'other.a', 'pack': 'other'}],
            'concepts': [{'id': 'concept.a', 'pack': 'concept'}],
            'packs': []}
        self.responses = {}
        for ident in ('other', 'concept', 'surface'):
            data = ('exact fixture bytes for ' + ident).encode()
            checksum = sha(data)
            path = archive_path(checksum)
            self.catalog['packs'].append({'id': ident, 'zip': 'demo/' + ident + '.zip',
                'archive_sha256': checksum, 'immutable_zip': path})
            self.responses[path] = data
        self.refresh()

    def refresh(self):
        self.responses['public-catalog.json'] = json.dumps(self.catalog).encode()
        self.expected = sha(self.responses['public-catalog.json'])

    def fetch(self, path, limit):
        self.calls.append((path, limit))
        return self.responses[path]

    def run_verify(self, expected=None, **kwargs):
        return verify(self.expected if expected is None else expected,
                      fetch=self.fetch, sleep=self.waits.append, **kwargs)

    def test_exact_catalog_and_bounded_material_concept_sample(self):
        report = self.run_verify()
        self.assertEqual(report['catalog_sha256'], self.expected)
        self.assertEqual(report['distinct_assets'], 3)
        self.assertEqual(report['approved_archives'], 3)
        self.assertEqual([p['pack'] for p in report['verified_archives']], ['surface', 'concept'])
        self.assertEqual([limit for _, limit in self.calls], [MAX_CATALOG, MAX_ZIP, MAX_ZIP])
        self.assertEqual(self.waits, [])

    def test_verified_catalog_output_preserves_exact_bytes(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / 'verified.json'
            self.run_verify(catalog_out=path)
            self.assertEqual(path.read_bytes(), self.responses['public-catalog.json'])
            self.assertEqual(sha(path.read_bytes()), self.expected)

    def test_failed_archive_verification_does_not_write_catalog(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / 'verified.json'
            target = next(p['immutable_zip'] for p in self.catalog['packs'] if p['id'] == 'surface')
            self.responses[target] = b'corrupted'
            with self.assertRaisesRegex(ValueError, 'archive SHA-256 mismatch'):
                self.run_verify(attempts=1, catalog_out=path)
            self.assertFalse(path.exists())

    def test_manual_selection(self):
        report = self.run_verify(sample_packs=['other'])
        self.assertEqual([p['pack'] for p in report['verified_archives']], ['other'])
        with self.assertRaisesRegex(ValueError, 'not a published collection'):
            self.run_verify(sample_packs=['missing'], attempts=1)

    def test_no_expected_hash_refuses_any_fetch(self):
        with self.assertRaisesRegex(ValueError, 'qualified catalog'):
            self.run_verify(expected='')
        self.assertEqual(self.calls, [])

    def test_stale_catalog_never_reads_archives_and_retries(self):
        with self.assertRaisesRegex(ValueError, 'catalog SHA-256'):
            self.run_verify(expected='a' * 64)
        self.assertEqual(self.calls, [('public-catalog.json', MAX_CATALOG)] * 3)
        self.assertEqual(self.waits, [10, 20])

    def test_recovers_from_transient_catalog_fetch(self):
        original = self.fetch
        def flaky(path, limit):
            if not self.calls:
                self.calls.append((path, limit))
                raise OSError('temporary DNS failure')
            return original(path, limit)
        self.fetch = flaky
        self.assertEqual(self.run_verify()['distinct_assets'], 3)
        self.assertEqual(self.waits, [10])

    def test_archive_corruption_fails(self):
        path = next(p['immutable_zip'] for p in self.catalog['packs'] if p['id'] == 'surface')
        self.responses[path] = b'wrong bytes'
        with self.assertRaisesRegex(ValueError, 'archive SHA-256 mismatch'):
            self.run_verify(attempts=1)

    def test_invalid_pin_is_rejected_even_with_matching_catalog_hash(self):
        self.catalog['packs'][0].pop('immutable_zip')
        self.refresh()
        with self.assertRaisesRegex(ValueError, 'Missing exact immutable'):
            self.run_verify(attempts=1)
        self.assertEqual(len(self.calls), 1)

    def test_duplicate_asset_rejected(self):
        self.catalog['assets'].append(self.catalog['assets'][0])
        self.refresh()
        with self.assertRaisesRegex(ValueError, 'Duplicate hosted asset'):
            self.run_verify(attempts=1)

    def test_retired_publisher_refuses_without_remote_access(self):
        root = Path(__file__).resolve().parents[1]
        result = subprocess.run(['bash', str(root/'publish-to-github.sh')],
                                capture_output=True, text=True, timeout=10)
        self.assertEqual(result.returncode, 2)
        self.assertIn('legacy publisher is retired', result.stderr)


if __name__ == '__main__':
    unittest.main()
