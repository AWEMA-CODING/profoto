import sys, tempfile, time, hashlib, json
from pathlib import Path
import unittest
import numpy as np
from PIL import Image,ImageDraw
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
from main import Studio,analyse,place,overlap,read_image

def wait(s):
    end=time.time()+90
    while s.busy() and time.time()<end:time.sleep(.04)
    assert not s.busy(),'Job timeout'
    assert s.job['status'] not in ['failed','partial'],s.job

class EngineTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(prefix='signe-test-');self.root=Path(self.tmp.name)
        self.s=Studio(self.root/'data')
        self.white=Image.new('RGBA',(250,80),(0,0,0,0));ImageDraw.Draw(self.white).rectangle((20,20,230,60),fill='white')
        self.black=Image.new('RGBA',(250,80),(0,0,0,0));ImageDraw.Draw(self.black).rectangle((20,20,230,60),fill='black')
        self.white.save(self.root/'white.png');self.black.save(self.root/'black.png')
        self.s.update_settings({'logo':str(self.root/'white.png'),'slot':0})
        self.s.update_settings({'logo':str(self.root/'black.png'),'slot':1})

    def tearDown(self):
        self.s.db.close();self.tmp.cleanup()

    def test_contrast_and_faces(self):
        for value,expected in [(20,0),(235,1)]:
            im=Image.new('RGB',(1200,800),(value,value,value));a=analyse(im)
            a['faces']=[[.72,.7,.28,.3]]
            plan=place(im,a,[self.white,self.black],self.s.settings)
            self.assertEqual(plan['variant'],expected)
            self.assertEqual(overlap([plan[k] for k in ['x','y','w','h']],a['faces'][0]),0)

    def test_batch_export_unicode_duplicates_and_resume(self):
        sources=[]
        for folder,value in [('mariage été',25),('portrait',230)]:
            d=self.root/folder;d.mkdir();p=d/'photo.jpg'
            Image.new('RGB',(1200,800),(value,)*3).save(p,quality=95)
            sources.append(p)
        hashes=[hashlib.sha256(x.read_bytes()).hexdigest() for x in sources]
        self.s.import_photos({'paths':[str(x) for x in sources]});wait(self.s)
        self.assertEqual(len(self.s.photos),2)
        self.s.import_photos({'paths':[str(x) for x in sources]});self.assertFalse(self.s.busy());self.assertEqual(len(self.s.photos),2)
        self.s.export({'directory':str(self.root)});wait(self.s)
        output=Path(self.s.job['output']);files=list(output.glob('*.jpg'))
        self.assertEqual(len(files),2);self.assertNotEqual(files[0].name,files[1].name)
        self.assertEqual(hashes,[hashlib.sha256(x.read_bytes()).hexdigest() for x in sources])
        written={p.name:p.stat().st_mtime_ns for p in files}
        self.s.export({'directory':str(self.root),'resume':True});wait(self.s)
        self.assertEqual(written,{p.name:p.stat().st_mtime_ns for p in files})
        with Image.open(files[0]) as im:self.assertEqual(im.size,(1200,800))

    def test_manual_bounds_and_saved_project(self):
        p=self.root/'portrait.png';Image.new('RGB',(600,900),'gray').save(p)
        self.s.import_photos({'paths':[str(p)]});wait(self.s)
        photo=self.s.photos[0]
        self.s.update_photo({'id':photo['id'],'x':2,'y':-1,'w':.2,'variant':1})
        self.assertEqual(photo['plan']['x'],.8);self.assertEqual(photo['plan']['y'],0)
        self.assertFalse(photo['review']);self.assertTrue(photo['manual'])
        other=Studio(self.root/'data');self.assertEqual(other.photos[0]['plan'],photo['plan']);other.db.close()
        with self.assertRaises(ValueError):self.s.update_photo({'id':photo['id'],'w':float('nan')})

    def test_orientation_and_corrupt_file(self):
        p=self.root/'rotated.jpg';exif=Image.Exif();exif[274]=6
        Image.new('RGB',(120,80),'red').save(p,exif=exif)
        im,exif,_=read_image(p);self.assertEqual(im.size,(80,120))
        bad=self.root/'broken.jpg';bad.write_text('not an image')
        self.s.import_photos({'paths':[str(p),str(bad)]})
        while self.s.busy():time.sleep(.03)
        self.assertEqual(len(self.s.photos),1);self.assertEqual(self.s.job['status'],'partial')
        self.assertEqual(len(self.s.job['errors']),1)

    def test_cancel_resume_and_incremental_previews(self):
        paths=[]
        for i in range(8):
            p=self.root/f'photo_{i}.jpg';Image.new('RGB',(1400,900),(20+i*25,)*3).save(p);paths.append(str(p))
        self.s.import_photos({'paths':paths});wait(self.s)
        full=self.s.state({});versions={p['id']:p['version'] for p in full['photos']}
        delta=self.s.state({'photoVersions':versions})
        self.assertTrue(all('preview' not in p for p in delta['photos']))
        self.s.export({'directory':str(self.root)});self.s.stop.set()
        while self.s.busy():time.sleep(.03)
        self.assertEqual(self.s.job['status'],'cancelled')
        self.s.export({'directory':str(self.root),'resume':True});wait(self.s)
        self.assertEqual(len(list(Path(self.s.job['output']).glob('*.jpg'))),8)
        self.s.update_settings({'changes':{'size':21}});self.s.stop.set()
        while self.s.busy():time.sleep(.03)
        if any(p.get('pending') for p in self.s.photos):
            with self.assertRaises(ValueError):self.s.export({'directory':str(self.root)})
        self.s.update_settings({'changes':{'size':21}});wait(self.s)
        self.assertFalse(any(p.get('pending') for p in self.s.photos))

if __name__=='__main__':unittest.main(verbosity=2)
