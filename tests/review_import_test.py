import json,sqlite3,tempfile,sys,time,copy
from pathlib import Path
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
from main import Studio
ROOT=Path(__file__).resolve().parents[1]
DOC=json.loads((ROOT/'validation-12-acceptee.json').read_text('utf-8'))
BASE=json.loads((ROOT.parent.parent/'work/comparison/project-snapshot.json').read_text('utf-8'))
import os
# Real client lot (not in git). It moved from Downloads to D: ; PROFOTO_REAL_LOT overrides.
def _lot_dir():
 first=Path(BASE['photos'][0]['path']).parent
 for d in [os.environ.get('PROFOTO_REAL_LOT'),str(first),'D:/SAve abidjan Media/transfer-01a17a10']:
  if d and (Path(d)/Path(BASE['photos'][0]['path']).name).is_file():return Path(d)
LOT=_lot_dir()

@unittest.skipUnless(LOT,'Lot réel Abidjan Media introuvable : définir PROFOTO_REAL_LOT')
class ReviewImportTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.data=Path(self.tmp.name)
  seed=copy.deepcopy(BASE);ids={p['id'] for p in DOC['photos']};seed['photos']=[p for p in seed['photos'] if p['id'] in ids]
  for p in seed['photos']:p['path']=str(LOT/Path(p['path']).name)
  seed['job']={'kind':'idle','status':'idle','done':0,'total':0,'errors':[]};seed['settings']['invisible']=True;seed['settings']['creator']='Abidjan Media & Co - Jayboy'
  with sqlite3.connect(self.data/'atelier.sqlite') as c:c.execute('create table state (key text primary key,value text)');c.execute('insert into state values (?,?)',('project',json.dumps(seed)))
  c.close()
  self.s=Studio(self.data)
 def tearDown(self):self.s.db.close();self.tmp.cleanup()
 def test_exact_approved_plans_and_settings_are_preserved(self):
  self.s.apply_review({'path':str(ROOT/'validation-12-acceptee.json')})
  deadline=time.time()+60
  while self.s.busy() and time.time()<deadline:time.sleep(.05)
  self.assertEqual(self.s.job['status'],'done');self.assertEqual(self.s.job['errors'],[])
  self.assertEqual(self.s.settings['placementMode'],'negative-space');self.assertTrue(self.s.settings['invisible']);self.assertEqual(self.s.settings['creator'],'Abidjan Media & Co - Jayboy')
  byid={p['id']:p for p in self.s.photos}
  for choice in DOC['photos']:
   p=byid[choice['id']];self.assertTrue(p['userValidated']);self.assertTrue(p['manual'])
   for key in ['x','y','w','variant']:self.assertAlmostEqual(p['plan'][key],choice['plan'][key])
 def test_incomplete_approval_does_not_change_project(self):
  doc=copy.deepcopy(DOC);doc['photos'][0]['status']='pending';file=self.data/'invalid.json';file.write_text(json.dumps(doc),'utf-8')
  before=copy.deepcopy(self.s.photos)
  with self.assertRaises(ValueError):self.s.apply_review({'path':str(file)})
  self.assertEqual(before,self.s.photos)
 def test_changed_coordinates_are_rejected(self):
  doc=copy.deepcopy(DOC);doc['photos'][0]['plan']['x']=.5;file=self.data/'invalid.json';file.write_text(json.dumps(doc),'utf-8')
  with self.assertRaises(ValueError):self.s.apply_review({'path':str(file)})

if __name__=='__main__':unittest.main(verbosity=2)
