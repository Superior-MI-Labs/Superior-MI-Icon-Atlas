"""Real ZIP and image fixtures for the shared structural integrity gate."""
import hashlib
import io
import json
import struct
import tempfile
import unittest
import zipfile
from pathlib import Path

from PIL import Image
from tools.validate_visual_pack import check


class ArchiveIntegrityTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / 'pack.zip'
        output = io.BytesIO()
        pixels = bytes((i * 73 + i // 11) % 256 for i in range(64 * 64 * 3))
        Image.frombytes('RGB', (64, 64), pixels).save(output, format='PNG')
        self.png = output.getvalue()

    def make_zip(self, image=None, checksum=None, supplemental=False,
                 compression=zipfile.ZIP_DEFLATED):
        image = self.png if image is None else image
        texture = {'path': 'textures/sheet.png', 'width_px': 64, 'height_px': 64}
        if checksum is not None:
            texture['sha256'] = checksum
        manifest = {
            'schema': 'smi-visual-pack/1', 'pack_id': 'test.integrity',
            'version': '1.0.0', 'textures': {'sheet': texture},
            'assets': [{'id': 'test.integrity.region', 'kind': 'region',
                        'texture': 'sheet', 'rect_px': [0, 0, 64, 64]}],
        }
        with zipfile.ZipFile(self.path, 'w', compression) as z:
            z.writestr('manifest.json', json.dumps(manifest))
            z.writestr('textures/sheet.png', image)
            if supplemental:
                for i, data in enumerate(([1, 2], None, 'note', 42, False)):
                    z.writestr(f'extra-{i}.json', json.dumps(data))

    def test_correct_declared_checksum(self):
        self.make_zip(checksum=hashlib.sha256(self.png).hexdigest())
        self.assertEqual(check(self.path), [])

    def test_legacy_texture_without_checksum(self):
        self.make_zip()
        self.assertEqual(check(self.path), [])

    def test_wrong_declared_checksum(self):
        self.make_zip(checksum='0' * 64)
        errors = check(self.path)
        self.assertTrue(any('Texture SHA-256 mismatch' in e for e in errors), errors)

    def test_truncated_pixels_with_valid_header_and_zip_crc(self):
        damaged = self.png[:len(self.png) // 2]
        with Image.open(io.BytesIO(damaged)) as im:
            self.assertEqual(im.size, (64, 64))
            with self.assertRaises(OSError):
                im.load()
        self.make_zip(image=damaged, checksum=hashlib.sha256(damaged).hexdigest())
        with zipfile.ZipFile(self.path) as z:
            self.assertIsNone(z.testzip())
        errors = check(self.path)
        self.assertTrue(any('Invalid image' in e for e in errors), errors)

    def test_non_object_supplemental_json_is_not_a_manifest(self):
        self.make_zip(supplemental=True)
        self.assertEqual(check(self.path), [])

    def damage_member(self, mutate):
        with zipfile.ZipFile(self.path) as z:
            offset = z.getinfo('textures/sheet.png').header_offset
        raw = bytearray(self.path.read_bytes())
        name_len, extra_len = struct.unpack_from('<HH', raw, offset + 26)
        payload = offset + 30 + name_len + extra_len
        raw[payload] = mutate(raw[payload])
        self.path.write_bytes(raw)

    def test_bad_member_crc_is_reported(self):
        self.make_zip(compression=zipfile.ZIP_STORED)
        self.damage_member(lambda byte: byte ^ 1)
        with zipfile.ZipFile(self.path) as z:
            self.assertEqual(z.testzip(), 'textures/sheet.png')
        errors = check(self.path)
        self.assertTrue(any('Corrupted ZIP member' in e for e in errors), errors)

    def test_invalid_deflate_stream_is_reported(self):
        self.make_zip()
        # BTYPE=3 is reserved and invalid in a raw DEFLATE block.
        self.damage_member(lambda byte: (byte & 0xf8) | 7)
        errors = check(self.path)
        self.assertTrue(any('Corrupted ZIP member' in e for e in errors), errors)


if __name__ == '__main__':
    unittest.main()
