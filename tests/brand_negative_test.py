import sys,tempfile,json
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
from main import Studio
workspace=Path(__file__).resolve().parents[3]/'work';root=Path(tempfile.mkdtemp(prefix='brand-negative-',dir=workspace));source=root/'source.png'
im=Image.new('RGBA',(120,90),(0,0,0,0));ImageDraw.Draw(im).rectangle((20,15,90,70),fill=(15,70,190,133));im.save(source)
s=Studio(root/'data');lib=s.brand_library();before=lib.prepare({'path':str(source)});folder=lib.draft_dir(before['draftId']);original=np.array(Image.open(folder/'cutout.png'))
negative=lib.prepare({'draftId':before['draftId'],'negative':True});result=np.array(Image.open(folder/'cutout.png'));assert np.array_equal(original[:,:,3],result[:,:,3]);assert np.array_equal(255-original[:,:,:3],result[:,:,:3]);assert negative['negative'] and negative['preserveOriginal']
restored=lib.prepare({'draftId':before['draftId'],'negative':False});assert np.array_equal(np.array(Image.open(folder/'cutout.png')),original)
negative=lib.prepare({'draftId':before['draftId'],'negative':True});created=lib.create({'draftId':negative['draftId'],'revision':negative['revision'],'name':'Négatif test','confirmed':True});kit=lib.get(created['id']);assert kit['cutout']['negative'];color,white,black=[np.array(Image.open(p)) for p in kit['paths']];assert tuple(color[5,5])==(240,185,65,133);assert np.array_equal(color[:,:,3],white[:,:,3]);assert np.array_equal(color[:,:,3],black[:,:,3]);assert np.all(white[:,:,:3]==255) and np.all(black[:,:,:3]==0)
opaque=Image.new('RGB',(120,90),'white');ImageDraw.Draw(opaque).rectangle((20,15,90,70),fill=(20,50,100));opaque.save(root/'opaque.png');plain=lib.prepare({'path':str(root/'opaque.png')});plain_rgba=np.array(Image.open(lib.draft_dir(plain['draftId'])/'cutout.png'));flipped=lib.prepare({'draftId':plain['draftId'],'negative':True});flipped_rgba=np.array(Image.open(lib.draft_dir(plain['draftId'])/'cutout.png'));assert np.array_equal(plain_rgba[:,:,3],flipped_rgba[:,:,3]);assert np.array_equal(255-plain_rgba[:,:,:3],flipped_rgba[:,:,:3]);assert Image.open(source).getpixel((25,25))==(15,70,190,133)
s.db.close();s=Studio(root/'data');assert s.brand_library().get(created['id'])['cutout']['negative'];s.db.close()
report={'passed':True,'checks':['Inversion exacte RGB','Alpha existant inchangé','Inversion après détourage sur fond uni','Désactivation réversible depuis la source','Variantes blanche/noire inchangées','Négatif enregistré dans le kit','Persistance après réouverture','Original inchangé']};print(json.dumps(report,ensure_ascii=False))
