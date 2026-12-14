import sys,tempfile,time,json
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine'))
from main import Studio
root=Path(tempfile.mkdtemp(prefix='export-root-',dir=Path(__file__).resolve().parents[3]/'work'));shoot=root/'shoot';nested=shoot/'nested';nested.mkdir(parents=True);(shoot/'resultat').mkdir();Image.new('RGB',(160,120),'blue').save(nested/'source.jpg');Image.new('RGB',(160,120),'red').save(shoot/'resultat'/'old-export.jpg')
s=Studio(root/'data');s.update_settings({'preset':'abidjan-media'})
def fake(photo):photo.update(width=160,height=120,faces=[],pending=False,version=1,review=False,plan={'x':.1,'y':.6,'w':.2,'h':.1,'variant':1})
def wait():
 for _ in range(300):
  if s.job['status']!='running':break
  time.sleep(.02)
 assert s.job['status']=='done',s.job
s.process_photo=fake;s.import_photos({'paths':[str(shoot)]});wait();assert len(s.photos)==1;assert s.photos[0]['name']=='source.jpg';assert s.default_export_dir()==str(shoot/'resultat');s.export({});wait();assert Path(s.job['output']).parent==shoot/'resultat';s.db.close();s=Studio(root/'data');assert s.import_root==str(shoot);assert s.default_export_dir()==str(shoot/'resultat');s.dispatch('clear',{});assert s.default_export_dir()=='';s.process_photo=fake;s.import_photos({'paths':[str(nested/'source.jpg')]});wait();assert s.default_export_dir()==str(nested/'resultat');s.db.close();print(json.dumps({'passed':True,'checks':['Racine du dossier chargé conservée pour les sous-dossiers','Exports précédents dans resultat non réimportés','Export API sans dossier explicite','Racine conservée après redémarrage','Remise à zéro à la suppression du lot','Sélection de fichiers : dossier parent utilisé']},ensure_ascii=False))
