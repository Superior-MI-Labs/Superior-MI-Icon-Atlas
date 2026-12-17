"""Cross-runtime profile fixtures through the canonical, non-executing ZIP validator."""
import copy
import json
from pathlib import Path
import tempfile
import unittest
import zipfile
from tools.validate_visual_pack import check

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = json.loads((ROOT / 'tests/fixtures/narrative-character.json').read_text())
SOURCE = ROOT / 'examples/character-animations'


def definitions():
    f = copy.deepcopy(FIXTURE)
    first = json.loads((SOURCE / 'manifest.json').read_text())
    first['concepts'] = [f['concepts'][0]]
    next(a for a in first['assets'] if a['id'] == 'smi.example.robot.actor')['concept_id'] = f['concepts'][0]['id']
    second = {
        'schema': 'smi-visual-pack/1', 'pack_id': 'test.second',
        'version': '1', 'license': 'CC0-1.0',
        'textures': {'t': {'path': 'textures/atlas.png', 'width_px': 384, 'height_px': 192}},
        'assets': [{'id': 'test.second.icon', 'kind': 'region', 'texture': 't',
                    'rect_px': [0, 0, 96, 96], 'concept_id': f['concepts'][1]['id']}],
        'concepts': [f['concepts'][1]], 'narrative_profiles': f['narrative_profiles']
    }
    return first, second


def validate(*packs):
    with tempfile.TemporaryDirectory() as tmp:
        archive = Path(tmp) / 'fixture.zip'
        with zipfile.ZipFile(archive, 'w') as z:
            for idx, pack in enumerate(packs):
                z.writestr(f'p{idx}/manifest.json', json.dumps(pack))
                z.write(SOURCE / 'textures/atlas.png', f'p{idx}/textures/atlas.png')
        return check(archive)


class NarrativeContractTests(unittest.TestCase):
    def test_real_actor_pack_and_shared_profiles(self):
        self.assertEqual(validate(json.loads((SOURCE / 'manifest.json').read_text())), [])
        self.assertEqual(validate(*definitions()), [])

    def test_reject_invalid_profile_references_and_graphs(self):
        changes = [
            lambda a, b: b['narrative_profiles'].pop(),
            lambda a, b: b['narrative_profiles'].append(copy.deepcopy(b['narrative_profiles'][0])),
            lambda a, b: a['concepts'][0]['narrative'].update(personality='test.dialogue.beacon'),
            lambda a, b: a['concepts'][0].update(narrative={}),
            lambda a, b: a['concepts'][0]['narrative']['dialogues'].append('test.dialogue.beacon'),
            lambda a, b: b['concepts'][0].pop('narrative'),
            lambda a, b: b['narrative_profiles'][0]['traits'].append('patient'),
            lambda a, b: b['narrative_profiles'][0].update(traits=['   ']),
            lambda a, b: b['narrative_profiles'][0].update(execute='not supported'),
            lambda a, b: b['narrative_profiles'][1].update(entry='missing'),
            lambda a, b: b['narrative_profiles'][1]['lines'].append({'id':'unused','text':'unused','choices':[]}),
            lambda a, b: b['narrative_profiles'][1]['lines'].append(copy.deepcopy(b['narrative_profiles'][1]['lines'][0])),
            lambda a, b: b['narrative_profiles'][1]['lines'][0]['choices'][0].update(next='missing'),
            lambda a, b: b['narrative_profiles'][1]['lines'][0]['choices'][1].update(label='Where is the mine?'),
            lambda a, b: b['narrative_profiles'][1]['lines'][1].update(choices=[{'label':'Return','next':'greeting'}]),
            lambda a, b: b['narrative_profiles'][1]['lines'][0]['choices'][0].update(action={'op':'award'}),
        ]
        for i, change in enumerate(changes):
            with self.subTest(case=i):
                a, b = definitions()
                change(a, b)
                self.assertTrue(validate(a, b))


if __name__ == '__main__':
    unittest.main()
