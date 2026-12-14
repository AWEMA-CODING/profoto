import sys,unittest
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
from aesthetic import candidates

class AestheticTests(unittest.TestCase):
    def setUp(self):
        self.image=Image.new('RGB',(1200,800),'#171717')
        self.logo=Image.new('RGBA',(300,100),'white')
        self.analysis={'gray':np.full((160,240),.09),'sal':np.zeros((160,240)),'edges':np.zeros((160,240)),'faces':[]}
        self.settings={'size':9,'opacity':92,'anchor':'br'}
        self.assessment={'forbidden':np.zeros((160,240),np.uint8),'segmentation_ok':True}

    def test_accepts_edge_without_crop_minimum(self):
        options=candidates(self.image,self.analysis,[self.logo],self.settings,self.assessment)
        self.assertTrue(options)
        self.assertEqual(options[0]['anchor'],'br')
        self.assertLess(options[0]['cropAreaLoss'],.1)
        self.assertTrue(all(p['w']<=.09 for p in options))

    def test_person_veto_cannot_be_compensated(self):
        self.assessment['forbidden'][:]=1
        self.assertEqual(candidates(self.image,self.analysis,[self.logo],self.settings,self.assessment),[])

    def test_failure_to_analyse_requires_validation(self):
        self.assessment['segmentation_ok']=False
        self.assertEqual(candidates(self.image,self.analysis,[self.logo],self.settings,self.assessment),[])

    def test_prefers_other_corner_over_person(self):
        self.assessment['forbidden'][100:,150:]=1
        options=candidates(self.image,self.analysis,[self.logo],self.settings,self.assessment)
        self.assertTrue(options)
        self.assertEqual(options[0]['personOverlap'],0)
        self.assertNotEqual(options[0]['anchor'],'br')

    def test_cluttered_scene_does_not_force_a_mark(self):
        self.analysis['edges'][:]=1
        self.assertEqual(candidates(self.image,self.analysis,[self.logo],self.settings,self.assessment),[])

if __name__=='__main__':unittest.main(verbosity=2)
