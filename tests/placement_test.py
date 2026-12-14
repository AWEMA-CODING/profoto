import sys,unittest
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
from main import place,crop_cost,overlap

class PlacementTests(unittest.TestCase):
    def setUp(self):
        self.logo=Image.new('RGBA',(300,90),(255,255,255,255))
        self.image=Image.new('RGB',(1200,800),'#181818')
        self.analysis={'gray':np.full((160,240),.094),'sal':np.zeros((160,240)),'edges':np.zeros((160,240)),'faces':[]}
        self.settings={'size':9,'opacity':92,'anchor':'br'}

    def test_more_crop_loss_without_larger_logo(self):
        discrete=place(self.image,self.analysis,[self.logo],{**self.settings,'placementMode':'discretion'})
        protected=place(self.image,self.analysis,[self.logo],{**self.settings,'placementMode':'protection'})
        self.assertLess(discrete['cropAreaLoss'],.1)
        self.assertGreater(protected['cropAreaLoss'],.2)
        self.assertLessEqual(protected['w'],.09)
        self.assertFalse(protected['review'])
        # Removing 10% from any one edge cannot remove this entire mark.
        x,y,w,h=[protected[k] for k in ('x','y','w','h')]
        for crop in ([.1,0,.9,1],[0,0,.9,1],[0,.1,1,.9],[0,0,1,.9]):
            self.assertGreater(overlap([x,y,w,h],crop),0)

    def test_faces_are_excluded_even_for_interior_placement(self):
        self.analysis['faces']=[[.3,.2,.4,.55]]
        p=place(self.image,self.analysis,[self.logo],{**self.settings,'placementMode':'protection'})
        self.assertEqual(overlap([p[k] for k in ('x','y','w','h')],self.analysis['faces'][0]),0)

    def test_geometry_is_least_of_four_removing_crops(self):
        loss,_=crop_cost([.4,.35,.1,.05],np.zeros((100,100)))
        self.assertAlmostEqual(loss,.4)
        loss,_=crop_cost([.9,.9,.07,.04],np.ones((100,100)))
        self.assertAlmostEqual(loss,.1)

    def test_unavoidable_face_overlap_is_flagged(self):
        self.analysis['faces']=[[0,0,1,1]]
        p=place(self.image,self.analysis,[self.logo],{**self.settings,'placementMode':'protection'})
        self.assertTrue(p['review']);self.assertIn('Visage',p['reason'])

if __name__=='__main__':unittest.main(verbosity=2)
