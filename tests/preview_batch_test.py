import sys,tempfile,threading,unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
import main

class PreviewBatchTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name)
        self.s=main.Studio(self.root/'data')
        p=self.root/'photo.jpg';Image.new('RGB',(1800,1200),'gray').save(p)
        self.s.photos=[{'id':str(i),'path':str(p),'version':1,'name':p.name,'plan':None,'pending':False} for i in range(25)]

    def tearDown(self):self.s.db.close();self.tmp.cleanup()

    def test_progressive_previews_without_losing_photos(self):
        versions={};counts=[]
        for _ in range(3):
            state=self.s.state({'revision':self.s.rev,'photoVersions':versions})
            self.assertTrue(state['changed']);self.assertEqual(len(state['photos']),25)
            ready=[p for p in state['photos'] if 'preview' in p]
            counts.append(len(ready));versions.update({p['id']:p['version'] for p in ready})
        self.assertEqual(counts,[12,12,1])
        self.assertFalse(self.s.state({'revision':self.s.rev,'photoVersions':versions})['changed'])

    def test_project_lock_is_free_while_decoding(self):
        entered=threading.Event();release=threading.Event();original=main.read_image
        def blocked(*args,**kwargs):
            entered.set();release.wait(3);return original(*args,**kwargs)
        with patch.object(main,'read_image',blocked):
            worker=threading.Thread(target=lambda:self.s.state({}));worker.start()
            self.assertTrue(entered.wait(2))
            acquired=self.s.lock.acquire(timeout=.2)
            if acquired:self.s.lock.release()
            release.set();worker.join(5)
            self.assertTrue(acquired,'Preview decoding must not prevent analysis progress saves')
            self.assertFalse(worker.is_alive())

if __name__=='__main__':unittest.main(verbosity=2)
