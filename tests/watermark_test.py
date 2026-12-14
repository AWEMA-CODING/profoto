"""Exercise the actual local watermark pipeline, including final JPEG decode."""
import json, sys, tempfile, time, socket
from pathlib import Path
from unittest.mock import patch
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
from main import Studio

root=Path(__file__).resolve().parents[1]
fixture=root.parent.parent/'work'/'fixtures'
def wait(s):
    deadline=time.time()+90
    while s.busy() and time.time()<deadline:time.sleep(.1)
    assert s.job['status']=='done',s.job

with tempfile.TemporaryDirectory(prefix='signe-watermark-') as d:
    s=Studio(Path(d)/'data')
    # A completely offline test: any unexpected connection is an error.
    with patch.object(socket,'create_connection',side_effect=RuntimeError('Network prohibited during local test')):
        s.update_settings({'logo':str(fixture/'logo-white.png'),'slot':0})
        s.import_photos({'paths':[str(fixture/'astronaut.png')]});wait(s)
        s.update_settings({'changes':{'invisible':True,'creator':'Studio Test AwemA'}})
        s.export({'directory':d});wait(s)
        photo=next(Path(s.job['output']).glob('*.jpg'))
        result=s.identify({'path':str(photo)})
        assert result['status']=='known' and result['creator']=='Studio Test AwemA' and result['match'],result
        absent=s.identify({'path':str(fixture/'astronaut.png')})
        assert absent['status']=='absent',absent
        results={'export_jpeg95':True,'unmarked_absent':True,'offline':True}
        with Image.open(photo) as im:
            for name,change in [('jpeg85',lambda x:x),('resize75',lambda x:x.resize((384,384)))]:
                dest=Path(d)/(name+'.jpg');change(im).save(dest,quality=85)
                decoded=s.identify({'path':str(dest)})
                results[name]=decoded['status']=='known'
        print(json.dumps(results))
        (root/'tests'/'watermark-results.json').write_text(json.dumps(results,indent=2),'utf-8')
    s.db.close()
