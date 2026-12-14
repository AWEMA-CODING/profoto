import sys,tempfile,json,hashlib
from pathlib import Path
from PIL import Image,ImageDraw
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
from main import Studio
root=Path(tempfile.mkdtemp(prefix='brand-edit-',dir=Path(__file__).resolve().parents[3]/'work'));source=root/'logo.png';im=Image.new('RGB',(320,180),'white');ImageDraw.Draw(im).rectangle((60,40,250,140),fill=(20,50,100));im.save(source);original_hash=hashlib.sha256(source.read_bytes()).hexdigest()
s=Studio(root/'data');lib=s.brand_library()
def fail(fn,part):
 try:fn();raise AssertionError('Expected error')
 except ValueError as e:assert part.casefold() in str(e).casefold(),str(e)
def create(name):
 p=lib.prepare({'path':str(source)});return lib.create({'draftId':p['draftId'],'revision':p['revision'],'name':name,'confirmed':True})['id']
def params(p,id,name):return {'id':id,'draftId':p['draftId'],'revision':p['revision'],'name':name,'confirmed':True}
a=create('Studio A');s.update_settings({'brandKit':a});count=len(lib.list()['kits']);created=lib.get(a)['created'];old_paths=list(lib.get(a)['paths'])
p=lib.begin_edit({'id':a});p=lib.prepare({'draftId':p['draftId'],'negative':True,'holes':True,'tolerance':35});fail(lambda:lib.update({**params(p,a,'Studio A'),'confirmed':False}),'Validez');result=lib.update(params(p,a,'Studio A'));assert result['applied'];assert lib.get(a)['id']==a;assert lib.get(a)['created']==created;assert len(lib.list()['kits'])==count;assert lib.get(a)['cutout']['negative'];assert Image.open(lib.get(a)['paths'][0]).getpixel((20,20))[:3]==(235,205,155);assert s.active_kit_id==a
# Reopen from immutable original; turning negative off restores original foreground.
p=lib.begin_edit({'id':a});assert p['negative'];p=lib.prepare({'draftId':p['draftId'],'negative':False,'holes':False});lib.update(params(p,a,'Studio A renommé'));assert Image.open(lib.get(a)['paths'][0]).getpixel((20,20))[:3]==(20,50,100);assert lib.get(a)['name']=='Studio A renommé'
# Draft cancellation and stale edit protection.
snapshot=json.dumps(lib.get(a),sort_keys=True);p=lib.begin_edit({'id':a});lib.prepare({'draftId':p['draftId'],'negative':True});assert json.dumps(lib.get(a),sort_keys=True)==snapshot
one=lib.begin_edit({'id':a});two=lib.begin_edit({'id':a});lib.update(params(one,a,'Studio A renommé'));fail(lambda:lib.update(params(two,a,'Studio A renommé')),'changé')
b=create('Studio B');p=lib.begin_edit({'id':a});fail(lambda:lib.update(params(p,a,'STUDIO B')),'déjà');other=lib.begin_edit({'id':b});fail(lambda:lib.update(params(other,a,'Studio A renommé')),'autre kit')
# Deleting an inactive kit leaves the active kit unchanged; the name can be reused.
fail(lambda:lib.delete({'id':b}),'Confirmez');lib.delete({'id':b,'confirmed':True});assert s.active_kit_id==a;assert all(k['id']!=b for k in lib.list()['kits']);fail(lambda:lib.get(b),'supprimé');b2=create('Studio B');assert b2!=b
# Deleting an active kit retains photos, their sources and the invisible registry.
s.photos=[{'id':'photo-test','path':str(source),'name':source.name,'width':320,'height':180,'plan':{'x':.1,'y':.1,'w':.2,'h':.1,'variant':0},'version':3,'manual':True,'review':False}];s.db.execute('INSERT INTO registry VALUES (?,?,?,?,?)',('test-token','créateur','photo','hash','date'));s.db.commit();lib.delete({'id':a,'confirmed':True});assert not s.logos and not s.logo_paths and s.active_kit_id is None;assert len(s.photos)==1 and s.photos[0]['plan'] is None and s.photos[0]['review'];assert s.db.execute('SELECT count(*) FROM registry').fetchone()[0]==1;assert source.is_file();assert all(Path(p).is_file() for p in old_paths)
# Built-in deletion is persistent and not automatically recreated.
builtin=lib.begin_edit({'id':'abidjan-media'});builtin=lib.prepare({'draftId':builtin['draftId'],'negative':True});lib.update(params(builtin,'abidjan-media','Abidjan Media & Co'));assert lib.get('abidjan-media')['cutout']['negative'];assert len(lib.get('abidjan-media')['paths'])==3;lib.delete({'id':'abidjan-media','confirmed':True});s.db.close();s=Studio(root/'data');lib=s.brand_library();assert not any(k['id']=='abidjan-media' for k in lib.list()['kits']);assert not any(k['id']==a for k in lib.list()['kits']);assert any(k['id']==b2 for k in lib.list()['kits']);assert hashlib.sha256(source.read_bytes()).hexdigest()==original_hash;s.db.close()
report={'passed':True,'checks':['Modification avec même identifiant sans doublon','Source originale réutilisée à chaque édition','Détourage et négatif restaurés','Retour des couleurs originales','Validation obligatoire','Renommage sans collision','Annulation sans mutation','Édition périmée rejetée','Aperçu d’un autre kit rejeté','Suppression confirmée et persistante','Suppression inactive sans changer le kit actif','Réutilisation du nom supprimé','Suppression active sans perte de photos ni de registre','Kit fourni supprimable sans réapparition','Fichiers originaux inchangés']};print(json.dumps(report,ensure_ascii=False))
