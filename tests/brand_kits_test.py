import sys,tempfile,hashlib,json
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
from main import Studio
from brand_kits import cutout
root=Path(tempfile.mkdtemp(prefix='signe-brands-'))
def assert_error(fn,word):
    try:fn();raise AssertionError('Expected error: '+word)
    except ValueError as e:assert word.casefold() in str(e).casefold(),str(e)

def save_logo(target,bg='white'):
    im=Image.new('RGB',(640,360),bg);d=ImageDraw.Draw(im)
    d.rectangle((160,90,300,250),fill=(12,70,180));d.rectangle((195,125,265,215),fill='white')
    d.ellipse((360,105,500,245),fill=(210,30,80));im.save(target);return im
source=root/'logo-fond-blanc.png';original=save_logo(source);digest=hashlib.sha256(source.read_bytes()).hexdigest()
s=Studio(root/'atelier');library=s.brand_library();assert any(k['id']=='abidjan-media' for k in library.list()['kits'])
preview=library.prepare({'path':str(source)});assert preview['ready'];assert not preview['preserveOriginal']
folder=library.draft_dir(preview['draftId']);cut=Image.open(folder/'cutout.png');assert cut.getpixel((0,0))[3]==0;assert cut.getpixel((175,110))==(12,70,180,255);assert cut.getpixel((220,160))[3]==255
assert_error(lambda:library.create({'draftId':preview['draftId'],'name':'Studio test','revision':preview['revision']}),'Validez')
second=library.prepare({'draftId':preview['draftId'],'holes':True});assert Image.open(folder/'cutout.png').getpixel((220,160))[3]==0
assert_error(lambda:library.create({'draftId':preview['draftId'],'name':'Studio test','revision':preview['revision'],'confirmed':True}),'changé')
created=library.create({'draftId':second['draftId'],'name':'Studio test','revision':second['revision'],'confirmed':True});kit=library.get(created['id']);assert kit['labels']==['Couleur','Blanc','Noir'];assert all(kit['automatic'])
images=[np.array(Image.open(p).convert('RGBA')) for p in kit['paths']];assert np.array_equal(images[0][:,:,3],images[1][:,:,3]);assert np.array_equal(images[0][:,:,3],images[2][:,:,3]);assert np.all(images[1][:,:,:3]==255);assert np.all(images[2][:,:,:3]==0)
creator=s.settings['creator'];s.update_settings({'brandKit':created['id']});assert s.brand_name=='Studio test';assert s.active_kit_id==created['id'];assert s.settings['creator']==creator;assert len(s.logos)==3
again=library.prepare({'path':str(source)});assert_error(lambda:library.create({'draftId':again['draftId'],'name':'STUDIO TEST','revision':again['revision'],'confirmed':True}),'déjà')
assert hashlib.sha256(source.read_bytes()).hexdigest()==digest
s.db.close();s=Studio(root/'atelier');assert s.active_kit_id==created['id'];assert any(k['name']=='Studio test' for k in s.brand_library().list()['kits']);assert len(s.logos)==3
# Existing alpha is preserved exactly.
transparent=Image.new('RGBA',(120,80),(0,0,0,0));ImageDraw.Draw(transparent).ellipse((15,10,100,65),fill=(20,100,40,130));path=root/'transparent.png';transparent.save(path)
prepared=s.brand_library().prepare({'path':str(path)});assert prepared['preserveOriginal'];assert np.array_equal(np.array(Image.open(s.brand_library().draft_dir(prepared['draftId'])/'cutout.png')),np.array(transparent))
# JPEG on uniform background and white logo on black background.
jpeg=root/'logo.jpg';original.save(jpeg,quality=95);assert s.brand_library().prepare({'path':str(jpeg)})['ready']
black=Image.new('RGB',(200,120),'black');ImageDraw.Draw(black).rectangle((40,30,160,90),fill='white');result,info=cutout(black);assert result.getpixel((0,0))[3]==0;assert result.getpixel((80,60))==(255,255,255,255)
blank=root/'blank.png';Image.new('RGB',(160,90),'white').save(blank);empty=s.brand_library().prepare({'path':str(blank)});assert not empty['ready'];assert_error(lambda:s.brand_library().create({'draftId':empty['draftId'],'revision':empty['revision'],'confirmed':True,'name':'Blank'}),'exploitable')
noise=Image.fromarray(np.random.default_rng(7).integers(0,255,(160,200,3),dtype=np.uint8),'RGB');_,info=cutout(noise);assert info['warnings']
# Returning to built-in kit restores its original four variants.
s.update_settings({'brandKit':'abidjan-media'});assert len(s.logos)==4;assert s.logo_auto==[False,True,True,True];s.db.close()
report={'passed':True,'checks':['Détourage fond uni PNG/JPEG','Blanc sur fond noir','Détails blancs internes préservés','Option espaces fermés','Transparence existante identique','Validation obligatoire','Aperçu périmé rejeté','Noms dupliqués rejetés','Trois variantes et alpha identique','Bibliothèque persistante après redémarrage','Réutilisation du kit intégré','Créateur inchangé','Original source inchangé','Logo vide refusé','Avertissement fond complexe'],'fixtures':str(root)}
print(json.dumps(report,ensure_ascii=False))
