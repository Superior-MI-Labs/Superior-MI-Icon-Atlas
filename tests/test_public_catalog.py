"""Public catalog is built only from explicitly approved source collections."""
import json
import hashlib
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile
from tools.build_site import ROOT,concept_discovery,visual_references
from tests.site_fixture import shared_site, copied_site
from tools.asset_inventory import read_collection
from tools.prune_public_site import prune
from tools.validate_visual_pack import check

class PublicCatalogTests(unittest.TestCase):
    def test_concept_discovery_is_optional_and_separate_from_visual_capabilities(self):
        concepts={'test.sword':{'name':'Sword','capabilities':['repairable'],'rulesets':['smi.rules.d20/1']}}
        asset={'id':'test.icon','concept_id':'test.sword','capabilities':['animated']}
        self.assertEqual(concept_discovery(asset,concepts),{'concept_name':'Sword','concept_capabilities':['repairable'],'concept_rulesets':['smi.rules.d20/1']})
        self.assertEqual(asset['capabilities'],['animated'])
        self.assertEqual(concept_discovery({'concept_id':'unknown'},concepts),{})
        self.assertEqual(concept_discovery({**asset,'legacy':True},concepts),{})

    def test_public_approval_and_manifest_derived_records(self):
        with shared_site() as site:
            public=json.loads((site/'public-catalog.json').read_text())
            self.assertEqual(public['schema'],'smi-public-catalog/1')
            self.assertEqual(len(public['packs']),1+len(json.loads((ROOT/'publications.json').read_text())['collections']))
            self.assertEqual(public['legacy_count'],2073)
            publication=json.loads((ROOT/'publications.json').read_text())
            expected_count=sum(c['expected_assets'] for c in publication['collections'])
            self.assertGreaterEqual(expected_count,709)
            self.assertEqual(public['approved_count'],expected_count)
            self.assertTrue(all(c['visual_qa'] in ('pending','reviewed') for c in publication['collections']))
            self.assertEqual({a['visual_qa'] for a in public['assets'] if not a.get('legacy')},{'reviewed','pending'})
            self.assertIn('pixel-fantasy-icons',{p['id'] for p in public['packs']})
            self.assertEqual(public['packs'][0]['id'],'fantasy-rpg-hud-wave1')
            # The first authored pilots project only canonical data; no generated
            # asset-to-asset associations are written to the public catalog.
            concept_map={c['id']:c for c in public.get('concepts',[])}
            self.assertEqual(len(concept_map),len(public.get('concepts',[])))
            for folder in ('painterly-fantasy-seasonal-fern','royal-forge-hud-resources'):
                manifest=json.loads((ROOT/'examples'/folder/'manifest.json').read_text())
                for concept in manifest['concepts']:
                    projected=concept_map[concept['id']]
                    self.assertEqual(projected['pack'],folder)
                    self.assertEqual(projected['capabilities'],concept.get('capabilities',[]))
                    self.assertEqual(projected.get('discovery_offers'),concept.get('discovery_offers'))
                entries={asset['id']:asset for asset in public['assets'] if asset['pack']==folder}
                for asset in manifest['assets']:
                    if asset.get('concept_id'):
                        self.assertEqual(entries[asset['id']]['concept_id'],asset['concept_id'])
                    if asset.get('representation'):
                        self.assertEqual(entries[asset['id']]['representation'],asset['representation'])
            by_asset={a['id']:a for a in public['assets']}
            approved=set()
            for entry in publication['collections']:
                folder=ROOT/entry['path']
                _,packs=read_collection(folder)
                source=[a for _,pack in packs for a in pack['assets']]
                self.assertEqual(len(source),entry['expected_assets'])
                approved.update(a['id'] for a in source)
                for a in source:
                    self.assertEqual(by_asset[a['id']]['render_refs'],visual_references(a))
                archive=site/'demo'/(folder.name+'.zip')
                self.assertEqual(check(archive),[],str(archive))
                self.assertTrue(archive.is_file())
                pubpack=next(p for p in public['packs'] if p['id']==folder.name)
                self.assertEqual(pubpack['archive_sha256'],hashlib.sha256(archive.read_bytes()).hexdigest())
                self.assertTrue((site/'zip-core.js').is_file())
                if folder.name=='royal-forge-complete':
                    with ZipFile(archive) as z:
                        index=json.loads(z.read('collection.json'))
                        self.assertEqual(len(index['packs']),3)
                        bundled=[json.loads(z.read(ref['manifest'])) for ref in index['packs']]
                        ids=[a['id'] for pack in bundled for a in pack['assets']]
                        self.assertEqual(len(ids),len(set(ids)))
                        self.assertEqual(len(ids),1+362+219)
                        self.assertIn('smi.hud.royalforge.complete',ids)
                        self.assertEqual(len([n for n in z.namelist() if n.endswith('.png')]),3)
                if folder.name=='pixel-fantasy-icons':
                    with ZipFile(archive) as z:
                        self.assertFalse(any(n.startswith('source-') or n.startswith('qa/') or n=='authoring.json' for n in z.namelist()))
            from PIL import Image
            thumbs=[a for a in public['assets'] if a.get('thumbnail')]
            self.assertTrue(thumbs)
            self.assertTrue(all(not a.get('legacy') and a['kind']=='region' for a in thumbs))
            self.assertEqual({a['id'] for a in thumbs if a['pack']=='fantasy-recovered-chests-20261125'},
                             {a['id'] for a in public['assets'] if a['pack']=='fantasy-recovered-chests-20261125'})
            for path in {a['thumbnail'] for a in thumbs}:
                self.assertEqual(Path(path).stem,hashlib.sha256((site/path).read_bytes()).hexdigest())
                with Image.open(site/path) as image:
                    self.assertEqual(image.mode,'RGBA')
                    self.assertLessEqual(image.width,200);self.assertLessEqual(image.height,124)
            self.assertEqual(approved,{a['id'] for a in public['assets'] if not a.get('legacy')})
            self.assertEqual(len(public['assets']),2073+expected_count)
            self.assertEqual(public['synonyms'],json.loads((ROOT/'manifest.json').read_text())['search']['synonyms'])
            self.assertIn('white-geometric-monoline',public['styles'])
            archive=[a for a in public['assets'] if a.get('legacy')]
            self.assertTrue(all(a.get('domain') and a.get('review_status') for a in archive))
            self.assertTrue(any(a.get('concept_id') for a in archive))
            self.assertEqual(len({a['id'] for a in public['assets']}),2073+expected_count)
            # A playable showcase is metadata on a real asset, not an extra asset.
            demos=[a for a in public['assets'] if a.get('showcases')]
            self.assertEqual(len(demos),1)
            self.assertEqual(demos[0]['id'],'smi.sky.proto.actor.states')
            self.assertEqual(demos[0]['showcases'],[{'page':'sky-prototype.html','label':'Play Sky interactive prototype'}])
            self.assertIn('playable',demos[0]['aliases'])
            self.assertTrue((site/'sky-prototype.html').is_file())

            self.assertTrue(all(a.get('style') for a in public['assets']))
            for field in ('domain','style','subject','review','status','license','animated'):
                self.assertIn('id="'+field+'"',(site/'index.html').read_text())
            self.assertEqual(check(site/'demo/fantasy-rpg-hud-wave1.zip'),[])
            # Existing commercial-ready packs remain CC0. Explicitly named
            # preview collections are evaluation-only, not implicit CC0 grants.
            licensed=[a for a in public['assets'] if not a.get('legacy')]
            self.assertTrue(all(a.get('license') not in ('','UNKNOWN','UNSPECIFIED') for a in licensed))
            evaluation_packs={'sky-prototype','milink-wave02-coupons-20261218',
                              'milink-wave02-map-markers-20261218'}
            for preview in evaluation_packs:
                with self.subTest(preview=preview):
                    self.assertEqual({a['license'] for a in licensed if a['pack']==preview},
                                     {'PROTOTYPE-EVALUATION-ONLY'})
            self.assertTrue(all(a['license']=='CC0-1.0' for a in licensed if a['pack'] not in evaluation_packs))
            for pack,count in (('milink-wave02-coupons-20261218',288),
                               ('milink-wave02-map-markers-20261218',670)):
                entries=[a for a in licensed if a['pack']==pack]
                self.assertEqual(len(entries),count)
            self.assertNotIn('smi.milink.wave02.settlements-points-of-interest.r04c12',by_asset)
            self.assertNotIn('smi.milink.wave02.mieconomy-ar-community-nodes.r03c02',by_asset)
            self.assertEqual(sum(a.get('legacy',False) for a in public['assets']),2073)
            home=(site/'index.html').read_text().lower()
            self.assertNotIn('browse the 2,073-icon library',home)
            self.assertNotIn('white geometric monoline',home)
            self.assertNotIn('explore asset packs and starter templates',home)
            self.assertNotIn('featured.js',home)
            self.assertIn('asset-renderer.js',home)
            self.assertNotIn('catalog-data.js',home)
            self.assertIn('public-catalog.json',(site/'app.js').read_text())
            self.assertIn('asset-renderer.js',(site/'builder.html').read_text())
    def test_derived_capabilities_propagate_animation_not_semantic_claims(self):
        from tools.build_site import visual_capabilities
        assets={
            'r':{'id':'r','kind':'region','pivot':[.5,1],'tags':['wind-responsive']},
            's':{'id':'s','kind':'sequence','frames':[{'asset':'r'}]},
            'v':{'id':'v','kind':'state_set','states':{'idle':'r','walk':'s'}},
            'c':{'id':'c','kind':'composition','layers':[{'asset':'v'}],
                 'inputs':{'open':{'type':'boolean','default':False}},
                 'behavior':{'on':{'use':[{'op':'toggle','input':'open'}]}}}
        }
        memo={}
        self.assertEqual(visual_capabilities(assets['r'],assets,memo),['authored-pivot'])
        self.assertEqual(visual_capabilities(assets['v'],assets,memo),['animated','states'])
        self.assertEqual(visual_capabilities(assets['c'],assets,memo),['animated','layered','typed-inputs','visual-events','world-use'])
        self.assertNotIn('wind-responsive',memo['r'])

    def test_spatial_profile_dependencies_and_capabilities(self):
        from tools.validate_visual_pack import validate_spatial
        from tools.build_site import visual_capabilities
        root={'id':'front','kind':'region','spatial':{'height_ft':3,'views':{'elevation_deg':35.264,'assets':['front','v1','v2','v3']},'wind':{'bend':.4}}}
        lookup={a['id']:a for a in [root,*[{'id':f'v{i}','kind':'region'} for i in range(1,4)]]}
        self.assertEqual(validate_spatial(root,lookup),[])
        self.assertEqual(visual_capabilities(root,lookup,{}),['directional','spatial-profile','wind-responsive'])
        self.assertTrue(validate_spatial(root,{k:v for k,v in lookup.items() if k!='v3'}))
        root['spatial']['wind']['states']=[{'min_speed_ft_s':8,'state':'wind'}]
        self.assertTrue(validate_spatial(root,lookup))

    def test_showcase_reference_contract_rejects_unsafe_or_unpublished_pages(self):
        from tools.build_site import resolve_showcases
        with tempfile.TemporaryDirectory() as root:
            dest=Path(root)
            (dest/'demo.html').write_text('Prototype')
            packs=[{'assets':[{'id':'demo.actor'}]}]
            original={'showcases':[{'asset':'demo.actor','page':'demo.html',
                                    'label':'Play demo','keywords':['playable']}]}
            links,terms=resolve_showcases(original,packs,dest)
            self.assertEqual(links,{'demo.actor':[{'page':'demo.html','label':'Play demo'}]})
            self.assertEqual(terms['demo.actor'],['Play demo','playable'])
            for updates in ({'asset':'missing'}, {'page':'../demo.html'},
                            {'page':'https://example.com'}, {'page':'missing.html'},
                            {'label':' '}):
                bad=dict(original['showcases'][0],**updates)
                with self.subTest(updates=updates):
                    with self.assertRaises(ValueError):
                        resolve_showcases({'showcases':[bad]},packs,dest)
            with self.assertRaises(ValueError):
                resolve_showcases({'showcases':original['showcases']*2},packs,dest)

    def test_transparent_storyforge_atlas_cells_do_not_cut_through_neighbor_art(self):
        """Every crop boundary must lie in a transparent gutter, not across an icon."""
        from PIL import Image
        atlas_dirs=sorted((ROOT/'examples').glob('storyforge-atlases-*'))
        sheet_count=0
        region_count=0
        for folder in atlas_dirs:
            manifest=json.loads((folder/'manifest.json').read_text(encoding='utf-8'))
            for texture_id,texture in manifest['textures'].items():
                with Image.open(folder/texture['path']) as image:
                    foreground=image.getchannel('A').point(lambda alpha:255 if alpha>16 else 0)
                    regions=[a for a in manifest['assets'] if a.get('texture')==texture_id
                             and a.get('rect_px')!=[0,0,image.width,image.height]]
                    rows={}
                    for asset in regions:
                        x,y,w,h=asset['rect_px']
                        self.assertGreater(min(w,h),0,asset['id'])
                        self.assertLessEqual(x+w,image.width,asset['id'])
                        self.assertLessEqual(y+h,image.height,asset['id'])
                        self.assertIsNotNone(foreground.crop((x,y,x+w,y+h)).getbbox(),asset['id'])
                        rows.setdefault(y,[]).append(asset)
                        region_count+=1
                    y_end=0
                    for y,row in sorted(rows.items()):
                        self.assertEqual(y,y_end,(texture_id,'row start'))
                        row.sort(key=lambda a:a['rect_px'][0])
                        x_end=0
                        for asset in row:
                            x,_,w,h=asset['rect_px']
                            self.assertEqual(x,x_end,(asset['id'],'column start'))
                            if x:
                                self.assertIsNone(foreground.crop((x,y,x+1,y+h)).getbbox(),
                                                  (asset['id'],'neighboring icon on left edge'))
                            x_end=x+w
                        self.assertEqual(x_end,image.width,(texture_id,'last column'))
                        if y:
                            self.assertIsNone(foreground.crop((0,y,image.width,y+1)).getbbox(),
                                              (texture_id,'neighboring icon on top edge'))
                        y_end=y+row[0]['rect_px'][3]
                    self.assertEqual(y_end,image.height,(texture_id,'last row'))
                    sheet_count+=1
        self.assertGreaterEqual(sheet_count,24)
        self.assertGreaterEqual(region_count,1536)

    def test_deployed_site_excludes_old_public_files_and_starter_zips(self):
        with copied_site() as site:
            self.assertEqual(prune(site),len(json.loads((ROOT/'publications.json').read_text())['collections']))
            self.assertTrue((site/'demo/fantasy-rpg-hud-wave1.zip').is_file())
            self.assertTrue((site/'demo/royal-forge-controls.zip').is_file())
            self.assertTrue((site/'demo/royal-forge-hud-resources.zip').is_file())
            self.assertTrue((site/'demo/royal-forge-complete.zip').is_file())
            self.assertTrue((site/'demo/minimal-white-tech.zip').is_file())
            self.assertTrue((site/'demo/pixel-fantasy-icons.zip').is_file())
            self.assertIn('fantasy-rpg-hud-wave1.zip',(site/'ai-guide.html').read_text())
            for doc in (site/'ai').rglob('*.md'):
                self.assertNotRegex(doc.read_text(),r'\]\((?:\.\./)+demo/(?:icons|animated-icons|character-animations|interactive-hud|starter-pack|potions-collection)\.zip\)')
            for rel in ('catalog-data.js','featured-packs.json','manifest.json','manifests','demo/starter-pack.zip','demo/animated-icons.zip','demo/interactive-hud.zip'):
                self.assertFalse((site/rel).exists(),rel)
            self.assertEqual(len(list(site.glob('sheets/*/atlas.png'))),20)
            self.assertFalse(list(site.glob('sheets/*/black-outline.png')))
            self.assertTrue((site/'LICENSE').is_file())

    def test_legacy_sources_remain_archived(self):
        self.assertTrue((ROOT/'manifest.json').is_file())
        self.assertTrue((ROOT/'examples/icons/manifest.json').is_file())
        public=json.loads((ROOT/'publications.json').read_text())
        self.assertEqual(public['collections'][0]['path'],'examples/fantasy-rpg-hud-wave1')

if __name__=='__main__':unittest.main()