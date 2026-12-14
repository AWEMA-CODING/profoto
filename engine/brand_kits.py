"""Local brand library and conservative logo background removal. No downloads."""
import io,json,re,secrets,uuid,hashlib
from pathlib import Path
from datetime import datetime
import numpy as np
import cv2
from PIL import Image,ImageOps

def uri(im,size=520):
    import base64
    im=im.copy();im.thumbnail((size,size),Image.Resampling.LANCZOS);out=io.BytesIO();im.save(out,'PNG')
    return 'data:image/png;base64,'+base64.b64encode(out.getvalue()).decode('ascii')

def variants(im):
    bbox=im.getbbox()
    if not bbox:raise ValueError('Le détourage a effacé tout le logo. Réduisez la sensibilité ou importez un autre fichier.')
    color=im.crop(bbox);alpha=color.getchannel('A')
    white=Image.new('RGBA',color.size,'white');white.putalpha(alpha)
    black=Image.new('RGBA',color.size,'black');black.putalpha(alpha)
    return [color,white,black]

def cutout(image,tolerance=24,holes=False,preserve=True):
    rgba=np.array(image.convert('RGBA'));rgb=rgba[:,:,:3].astype(np.float32);alpha=rgba[:,:,3]
    transparent=bool(np.any(alpha<245))
    if transparent and preserve:
        return image.copy(),{'transparentInput':True,'preserveOriginal':True,'background':None,'method':'Transparence d’origine conservée','warnings':[]}
    border=np.concatenate((rgb[0],rgb[-1],rgb[:,0],rgb[:,-1]))
    quantized=(border//32).astype(np.int32);keys=quantized[:,0]*64+quantized[:,1]*8+quantized[:,2]
    key=np.bincount(keys,minlength=512).argmax();seed=np.median(border[keys==key],axis=0)
    cluster=border[np.max(np.abs(border-seed),axis=1)<=max(20,tolerance)]
    bg=np.median(cluster,axis=0) if len(cluster) else seed
    distance=np.max(np.abs(rgb-bg),axis=2)
    uniform=float(np.mean(np.max(np.abs(border-bg),axis=1)<=max(20,tolerance)))
    candidate=(distance<=tolerance).astype(np.uint8)
    if holes:removed=candidate.astype(bool)
    else:
        padded=np.pad(candidate,1,constant_values=1)
        _,labels=cv2.connectedComponents(padded,connectivity=8)
        removed=labels[1:-1,1:-1]==labels[0,0]
    new_alpha=alpha.astype(np.float32);new_alpha[removed]=0
    edge=(cv2.dilate(removed.astype(np.uint8),np.ones((3,3),np.uint8))>0)&(~removed)&(distance<tolerance+24)
    feather=np.clip((distance-tolerance)/24,0,1)
    new_alpha[edge]*=feather[edge]
    coverage=np.ones(alpha.shape,np.float32);coverage[edge]=feather[edge]
    corrected=rgb.copy()
    corrected[edge]=np.clip((rgb[edge]-(1-coverage[edge,None])*bg)/np.maximum(coverage[edge,None],.025),0,255)
    rgba[:,:,:3]=np.rint(corrected).astype(np.uint8);rgba[:,:,3]=np.rint(new_alpha).astype(np.uint8)
    result=Image.fromarray(rgba,'RGBA');warnings=[]
    if uniform<.75:warnings.append('Fond irrégulier détecté : vérifiez soigneusement le résultat. Un logo sur fond uni ou déjà transparent donnera un meilleur détourage.')
    if np.mean(removed)<.01:warnings.append('Très peu de fond a été retiré. Ajustez la sensibilité ou utilisez un fichier transparent.')
    if np.mean(rgba[:,:,3]>16)<.005:warnings.append('Le logo est presque entièrement effacé. Réduisez la sensibilité ou importez un autre fichier.')
    return result,{'transparentInput':transparent,'preserveOriginal':False,'background':[int(x) for x in bg],'method':'Fond uni — intérieur et extérieur' if holes else 'Fond uni — extérieur du logo','warnings':warnings,'borderUniformity':round(uniform,3)}

class BrandLibrary:
    def __init__(self,studio,root):
        self.studio=studio;self.root=Path(root);self.base=studio.data/'brands';self.base.mkdir(exist_ok=True)
        (self.base/'drafts').mkdir(exist_ok=True);(self.base/'library').mkdir(exist_ok=True)
        with studio.lock:
            studio.db.execute('CREATE TABLE IF NOT EXISTS brand_kits (id TEXT PRIMARY KEY,name TEXT NOT NULL,data TEXT NOT NULL)');studio.db.commit()
            if not self.get('abidjan-media',required=False,include_deleted=True):
                files=['normal','sans-fond','blanc','noir'];paths=[str(self.root/'public'/'kits'/'abidjan-media'/('abidjan-media-'+x+'.png')) for x in files]
                if all(Path(p).is_file() for p in paths):
                    stored=[];target=self.base/'library'/'abidjan-media';target.mkdir(exist_ok=True)
                    for label,source in zip(files,paths):
                        dest=target/(label+'.png')
                        with Image.open(source) as image:image.save(dest)
                        stored.append(str(dest))
                    self.insert({'id':'abidjan-media','name':'Abidjan Media & Co','builtin':True,'paths':stored,'labels':['Normal','Sans fond','Blanc','Noir'],'automatic':[False,True,True,True],'created':datetime.now().isoformat()})
            if studio.logo_paths and not studio.active_kit_id:
                if studio.brand_name=='Abidjan Media & Co' and self.get('abidjan-media',required=False):studio.active_kit_id='abidjan-media'
                else:
                    identifier='legacy-'+hashlib.sha256('|'.join(studio.logo_paths).encode()).hexdigest()[:16]
                    if not self.get(identifier,required=False):
                        name=studio.brand_name if studio.brand_name!='Kit personnalisé' else 'Mon kit existant'
                        self.insert({'id':identifier,'name':name,'paths':list(studio.logo_paths),'labels':list(studio.logo_labels),'automatic':list(studio.logo_auto),'created':datetime.now().isoformat(),'legacy':True})
                    studio.active_kit_id=identifier
                studio.save()
    def insert(self,item):
        self.studio.db.execute('INSERT INTO brand_kits VALUES (?,?,?)',(item['id'],item['name'],json.dumps(item,ensure_ascii=False)));self.studio.db.commit()
    def get(self,identifier,required=True,include_deleted=False):
        row=self.studio.db.execute('SELECT data FROM brand_kits WHERE id=?',(identifier,)).fetchone()
        if not row:
            if required:raise ValueError('Kit de marque introuvable.')
            return None
        item=json.loads(row[0])
        if item.get('deleted') and not include_deleted:
            if required:raise ValueError('Ce kit a été supprimé.')
            return None
        return item
    def list(self):
        with self.studio.lock:
            items=[json.loads(row[0]) for row in self.studio.db.execute('SELECT data FROM brand_kits ORDER BY name COLLATE NOCASE')]
        output=[]
        for kit in items:
            if kit.get('deleted'):continue
            previews=[]
            for i,p in enumerate(kit['paths']):
                try:
                    with Image.open(p) as im:preview=uri(im.convert('RGBA'),240)
                except OSError:preview=''
                previews.append({'label':kit['labels'][i],'preview':preview})
            output.append({k:kit[k] for k in ('id','name','created','builtin','legacy','updated') if k in kit}|{'variants':previews})
        return {'kits':output,'activeKitId':self.studio.active_kit_id}
    def draft_dir(self,identifier):
        if not re.fullmatch('[0-9a-f]{32}',str(identifier)):raise ValueError('Aperçu de logo inconnu.')
        folder=self.base/'drafts'/identifier
        if not (folder/'original.png').is_file():raise ValueError('Cet aperçu n’est plus disponible. Importez à nouveau votre logo.')
        return folder
    def prepare(self,p):
        tolerance=int(p.get('tolerance',24))
        if not 8<=tolerance<=90:raise ValueError('Sensibilité invalide.')
        if p.get('draftId'):
            folder=self.draft_dir(p['draftId']);identifier=p['draftId']
        else:
            source=Path(p.get('path','')).resolve()
            if not source.is_file():raise ValueError('Choisissez un logo PNG, JPEG ou WebP.')
            if source.stat().st_size>40*1024*1024:raise ValueError('Le logo dépasse 40 Mo. Utilisez une image plus légère.')
            with Image.open(source) as original:
                if original.format not in ('PNG','JPEG','WEBP'):raise ValueError('Formats acceptés : PNG, JPEG et WebP.')
                if original.width*original.height>24_000_000:raise ValueError('Le logo dépasse 24 mégapixels. Réduisez ses dimensions avant de l’importer.')
                original.load();image=ImageOps.exif_transpose(original).convert('RGBA');image.thumbnail((2400,2400),Image.Resampling.LANCZOS)
            identifier=uuid.uuid4().hex;folder=self.base/'drafts'/identifier;folder.mkdir();image.save(folder/'original.png')
        with Image.open(folder/'original.png') as original:image=original.convert('RGBA')
        result,info=cutout(image,tolerance,bool(p.get('holes')),bool(p.get('preserveOriginal',True)))
        if p.get('negative'):
            alpha=result.getchannel('A');result=ImageOps.invert(result.convert('RGB'));result.putalpha(alpha)
        result.save(folder/'cutout.png');ready=bool(result.getbbox()) and bool(np.mean(np.array(result.getchannel('A'))<245)>.005) and bool(np.mean(np.array(result.getchannel('A'))>16)>.005)
        meta={'id':identifier,'revision':secrets.token_hex(16),'ready':ready,'tolerance':tolerance,'holes':bool(p.get('holes')),'negative':bool(p.get('negative')),**info}
        if p.get('editKitId'):
            kit=self.get(p['editKitId'])
            (folder/'edit.json').write_text(json.dumps({'kitId':kit['id'],'baseRevision':kit.get('revision',kit['created'])}),'utf-8')
        (folder/'preview.json').write_text(json.dumps(meta,ensure_ascii=False),'utf-8')
        try:generated=variants(result)
        except ValueError:generated=[]
        return {'draftId':identifier,'before':uri(image),'after':uri(result),'variants':[{'label':label,'preview':uri(im,220)} for label,im in zip(['Couleur','Blanc','Noir'],generated)],**meta}
    def create(self,p):
        self.studio.ensure_free()
        if p.get('confirmed') is not True:raise ValueError('Validez le détourage avant d’enregistrer le kit.')
        name=str(p.get('name','')).strip()
        if not name or len(name)>120:raise ValueError('Donnez un nom au kit (120 caractères maximum).')
        folder=self.draft_dir(p.get('draftId'));meta=json.loads((folder/'preview.json').read_text('utf-8'))
        if meta['revision']!=p.get('revision'):raise ValueError('L’aperçu a changé. Vérifiez et validez le nouveau résultat.')
        if not meta['ready']:raise ValueError('Le logo détouré n’est pas exploitable. Ajustez le détourage ou utilisez un PNG transparent.')
        if meta.get('savedKit'):raise ValueError('Ce kit a déjà été enregistré.')
        with self.studio.lock:
            self.unique_name(name)
            with Image.open(folder/'cutout.png') as cut:generated=variants(cut.convert('RGBA'))
            identifier=uuid.uuid4().hex;target=self.base/'library'/identifier;target.mkdir();paths=[]
            with Image.open(folder/'original.png') as original:original.save(target/'original.png')
            for label,image in zip(['couleur','blanc','noir'],generated):
                dest=target/(label+'.png');image.save(dest);paths.append(str(dest))
            item={'id':identifier,'name':name,'paths':paths,'labels':['Couleur','Blanc','Noir'],'automatic':[True,True,True],'created':datetime.now().isoformat(),'revision':secrets.token_hex(16),'source':str(target/'original.png'),'cutout':{k:meta[k] for k in ('method','tolerance','holes','preserveOriginal','warnings')}|{'negative':meta.get('negative',False)}}
            self.insert(item);meta['savedKit']=identifier;(folder/'preview.json').write_text(json.dumps(meta,ensure_ascii=False),'utf-8')
        return {'id':identifier,'name':name,'message':'Kit enregistré avec ses trois variantes.'}
    def unique_name(self,name,exclude=None):
        for row in self.studio.db.execute('SELECT data FROM brand_kits'):
            kit=json.loads(row[0])
            if not kit.get('deleted') and kit['id']!=exclude and kit['name'].casefold()==name.casefold():raise ValueError('Un kit porte déjà ce nom. Choisissez un autre nom.')
    def begin_edit(self,p):
        self.studio.ensure_free();kit=self.get(p.get('id'))
        original=Path(kit.get('source',''))
        if not original.is_file():original=Path(kit['paths'][0]).parent/'original.png'
        warning=''
        if not original.is_file() and kit.get('builtin'):original=self.root/'public'/'kits'/'abidjan-media'/'logo-source.png'
        if not original.is_file():
            index=next((i for i,label in enumerate(kit['labels']) if label in ('Couleur','Sans fond','Principale')),0)
            original=Path(kit['paths'][index]);warning='Le fichier source historique n’est plus disponible : la variante couleur sert de point de départ. Vous pouvez changer le logo si nécessaire.'
        settings={} if warning else kit.get('cutout',{})
        preview=self.prepare({'path':str(original),'editKitId':kit['id'],'tolerance':settings.get('tolerance',24),'holes':settings.get('holes',False),'negative':settings.get('negative',False),'preserveOriginal':settings.get('preserveOriginal',True)})
        return {**preview,'kitId':kit['id'],'name':kit['name'],'sourceWarning':warning}
    def update(self,p):
        self.studio.ensure_free();kit=self.get(p.get('id'))
        if p.get('confirmed') is not True:raise ValueError('Validez le détourage avant d’enregistrer les modifications.')
        name=str(p.get('name','')).strip()
        if not name or len(name)>120:raise ValueError('Donnez un nom au kit (120 caractères maximum).')
        folder=self.draft_dir(p.get('draftId'));meta=json.loads((folder/'preview.json').read_text('utf-8'))
        if not (folder/'edit.json').is_file():raise ValueError('Ouvrez Modifier pour éditer ce kit.')
        edit=json.loads((folder/'edit.json').read_text('utf-8'))
        if edit['kitId']!=kit['id']:raise ValueError('Cet aperçu appartient à un autre kit.')
        if edit['baseRevision']!=kit.get('revision',kit['created']):raise ValueError('Ce kit a changé. Rouvrez sa modification pour repartir de sa dernière version.')
        if meta['revision']!=p.get('revision'):raise ValueError('L’aperçu a changé. Vérifiez et validez le nouveau résultat.')
        if not meta['ready']:raise ValueError('Le logo détouré n’est pas exploitable.')
        with self.studio.lock:
            self.unique_name(name,kit['id'])
            with Image.open(folder/'cutout.png') as cut:generated=variants(cut.convert('RGBA'))
            target=self.base/'library'/kit['id']/'versions'/uuid.uuid4().hex;target.mkdir(parents=True)
            with Image.open(folder/'original.png') as original:original.save(target/'original.png')
            paths=[]
            for label,image in zip(['couleur','blanc','noir'],generated):
                dest=target/(label+'.png');image.save(dest);paths.append(str(dest))
            kit.update(name=name,paths=paths,labels=['Couleur','Blanc','Noir'],automatic=[True,True,True],source=str(target/'original.png'),revision=secrets.token_hex(16),updated=datetime.now().isoformat(),cutout={k:meta[k] for k in ('method','tolerance','holes','preserveOriginal','warnings')}|{'negative':meta.get('negative',False)})
            self.studio.db.execute('UPDATE brand_kits SET name=?,data=? WHERE id=?',(name,json.dumps(kit,ensure_ascii=False),kit['id']));self.studio.db.commit()
        applied=self.studio.active_kit_id==kit['id']
        if applied:self.studio.update_settings({'brandKit':kit['id']})
        return {'id':kit['id'],'name':name,'applied':applied,'message':'Kit mis à jour.'}
    def delete(self,p):
        self.studio.ensure_free()
        if p.get('confirmed') is not True:raise ValueError('Confirmez la suppression du kit.')
        with self.studio.lock:
            kit=self.get(p.get('id'));active=self.studio.active_kit_id==kit['id']
            kit['deleted']=True;kit['deletedAt']=datetime.now().isoformat()
            self.studio.db.execute('UPDATE brand_kits SET data=? WHERE id=?',(json.dumps(kit,ensure_ascii=False),kit['id']));self.studio.db.commit()
            if active:
                self.studio.logos=[];self.studio.logo_paths=[];self.studio.logo_labels=[];self.studio.logo_auto=[];self.studio.active_kit_id=None;self.studio.brand_name='Kit personnalisé';self.studio.preview={}
                for photo in self.studio.photos:photo.update(plan=None,manual=False,userValidated=False,review=True,pending=False,reason='Choisissez un kit de marque',version=photo.get('version',0)+1)
            self.studio.save()
        return {'deleted':True,'wasActive':active,'message':'Kit supprimé. Choisissez un autre kit pour signer vos photos.' if active else 'Kit supprimé de la bibliothèque.'}
    def dispatch(self,method,p):
        if method=='brands_edit':return self.begin_edit(p)
        if method=='brands_update':return self.update(p)
        if method=='brands_delete':return self.delete(p)
        if method=='brands_list':return self.list()
        if method=='brands_prepare':return self.prepare(p)
        if method=='brands_create':return self.create(p)
        if method=='brands_use':return self.studio.update_settings({'brandKit':p.get('id')})
        raise ValueError('Action de kit inconnue.')
