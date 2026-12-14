import sys,unittest
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
from negative_space import negative_candidates

class NegativeSpaceTests(unittest.TestCase):
 def setUp(self):
  self.image=Image.new('RGB',(900,600),'#161616');self.logo=Image.new('RGBA',(300,100),'white')
  self.a={'gray':np.full((120,180),.09),'sal':np.zeros((120,180)),'edges':np.zeros((120,180)),'faces':[]}
  self.s={'size':9,'opacity':92,'anchor':'br'}
  self.mask=np.zeros((120,180),np.uint8)
 def call(self):return negative_candidates(self.image,self.a,[self.logo],self.s,{'segmentation_ok':True,'forbidden':self.mask})
 def test_interior_is_found_when_borders_are_occupied(self):
  self.mask[:20]=1;self.mask[-20:]=1;self.mask[:,:25]=1;self.mask[:,-25:]=1
  options=self.call();interior=next(p for p in options if p['family']=='interior')
  self.assertGreater(interior['x'],.1);self.assertGreater(interior['y'],.1)
  self.assertEqual(interior['personOverlap'],0)
 def test_different_families_are_spatially_distinct(self):
  self.mask[30:95,70:115]=1
  options=self.call();self.assertGreaterEqual(len(options),2)
  for i,p in enumerate(options):
   self.assertLessEqual(p['w'],.09)
   for q in options[:i]:self.assertGreaterEqual(np.hypot(p['x']+p['w']/2-q['x']-q['w']/2,p['y']+p['h']/2-q['y']-q['h']/2),.18)
 def test_no_candidate_is_forced_when_image_is_occupied(self):
  self.mask[:]=1;self.assertEqual(self.call(),[])
 def test_missing_segmentation_abstains(self):
  self.assertEqual(negative_candidates(self.image,self.a,[self.logo],self.s,{'segmentation_ok':False,'forbidden':self.mask}),[])

if __name__=='__main__':unittest.main(verbosity=2)
