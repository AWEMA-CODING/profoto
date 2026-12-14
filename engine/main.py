"""Profoto local engine. JSON lines over stdio; no server or network listener."""
from __future__ import annotations
import argparse, base64, contextlib, copy, hashlib, io, json, os, secrets, sqlite3, sys, threading, time, uuid
from datetime import datetime
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageOps, ImageCms

ROOT = Path(os.environ.get('SIGNE_ROOT', str(Path(__file__).resolve().parent.parent)))
_aesthetic_module=None
_negative_module=None
Image.MAX_IMAGE_PIXELS = 120_000_000
cv2.setNumThreads(2)

def data_uri(image, size=660):
    image = image.copy(); image.thumbnail((size, size), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    if image.mode == 'RGBA':
        image.save(out, 'PNG'); mime = 'png'
    else:
        image.convert('RGB').save(out, 'JPEG', quality=85); mime = 'jpeg'
    return f'data:image/{mime};base64,' + base64.b64encode(out.getvalue()).decode()

def read_image(path,max_size=None):
    with Image.open(path) as src:
        if max_size and src.format=='JPEG':src.draft('RGB',(max_size,max_size))
        src.load()
        img = ImageOps.exif_transpose(src)
        if max_size:img.thumbnail((max_size,max_size),Image.Resampling.LANCZOS)
        exif = img.getexif()
        for key in (274, 40962, 40963):
            if key in exif: del exif[key]
        profile = src.info.get('icc_profile')
        try:
            if profile:
                img = ImageCms.profileToProfile(img, ImageCms.ImageCmsProfile(io.BytesIO(profile)), ImageCms.createProfile('sRGB'), outputMode='RGB')
                profile = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
        except (ValueError, OSError):
            profile = None
        if img.mode in ('RGBA', 'LA') or 'transparency' in img.info:
            rgba = img.convert('RGBA'); bg = Image.new('RGBA', rgba.size, 'white'); bg.alpha_composite(rgba); img = bg.convert('RGB')
        return img.convert('RGB'), exif.tobytes(), profile

def fingerprint(image):
    g = np.array(image.convert('L').resize((9, 8)))
    return ''.join('1' if a else '0' for a in (g[:, 1:] > g[:, :-1]).flatten())

def overlap(a, b):
    x,y,w,h=a; xx,yy,ww,hh=b
    return max(0,min(x+w,xx+ww)-max(x,xx))*max(0,min(y+h,yy+hh)-max(y,yy))

def crop_cost(rect,importance):
    """Least area/subject loss among four straight crops that remove the whole logo."""
    x,y,w,h=rect
    if not isinstance(importance,dict):
        importance={'shape':importance.shape,'cols':np.r_[0,np.cumsum(importance.sum(axis=0))],'rows':np.r_[0,np.cumsum(importance.sum(axis=1))]}
    ih,iw=importance['shape'];cols,rows=importance['cols'],importance['rows']
    x0,x1=int(x*iw),min(iw,int(np.ceil((x+w)*iw)))
    y0,y1=int(y*ih),min(ih,int(np.ceil((y+h)*ih)))
    total=float(cols[-1])+1e-8
    cuts=[(x+w,float(cols[x1])/total),
          (1-x,float(cols[-1]-cols[x0])/total),
          (y+h,float(rows[y1])/total),
          (1-y,float(rows[-1]-rows[y0])/total)]
    return min(a for a,_ in cuts),min(a+.65*s for a,s in cuts)

def analyse(image):
    thumb=image.copy(); thumb.thumbnail((900,900))
    rgb=np.array(thumb); gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY)
    h,w=gray.shape
    model=ROOT/'engine'/'models'/'face_detection_yunet_2023mar.onnx'
    if model.exists():
        detector=cv2.FaceDetectorYN.create(str(model),'',(w,h),score_threshold=.7,nms_threshold=.3,top_k=300)
        _,detections=detector.detect(cv2.cvtColor(rgb,cv2.COLOR_RGB2BGR))
        faces=[] if detections is None else detections[:,:4]
    else:
        cascade=cv2.CascadeClassifier(cv2.data.haarcascades+'haarcascade_frontalface_default.xml')
        faces=cascade.detectMultiScale(gray,scaleFactor=1.1,minNeighbors=5,minSize=(24,24))
    protected=[]
    for x,y,fw,fh in faces:
        protected.append([max(0,float(x-fw*.3)/w),max(0,float(y-fh*.35)/h),min(1,float(fw*1.6)/w),min(1,float(fh*1.8)/h)])
    ok,sal=cv2.saliency.StaticSaliencySpectralResidual_create().computeSaliency(rgb)
    # Spectral residual normalises to [0,1]: on a near-uniform frame noise becomes "full attention" everywhere.
    if not ok or float(np.std(gray))<2: sal=np.zeros_like(gray,dtype=np.float32)
    edges=cv2.GaussianBlur(np.abs(cv2.Laplacian(gray,cv2.CV_32F)),(15,15),0)
    edges=edges/(float(edges.max())+1e-6)
    return {'faces':protected,'gray':gray/255.,'sal':sal,'edges':edges}

def place(image, analysis, logos, settings):
    """Balance legibility, subject preservation and loss imposed by a simple crop."""
    if settings.get('placementMode') in ('aesthetic','negative-space'):
        global _aesthetic_module
        if _aesthetic_module is None:
            import importlib.util
            spec=importlib.util.spec_from_file_location('signe_aesthetic',ROOT/'engine'/'aesthetic.py')
            _aesthetic_module=importlib.util.module_from_spec(spec);spec.loader.exec_module(_aesthetic_module)
            sys.modules.setdefault('aesthetic',_aesthetic_module)
        if settings.get('placementMode')=='negative-space':
            global _negative_module
            if _negative_module is None:
                import importlib.util
                spec=importlib.util.spec_from_file_location('signe_negative',ROOT/'engine'/'negative_space.py')
                _negative_module=importlib.util.module_from_spec(spec);spec.loader.exec_module(_negative_module)
            return _negative_module.place_negative(image,analysis,logos,settings,ROOT/'engine'/'models'/'human_segmentation_pphumanseg_2023mar.onnx')
        return _aesthetic_module.place_aesthetic(image,analysis,logos,settings,ROOT/'engine'/'models'/'human_segmentation_pphumanseg_2023mar.onnx')
    iw,ih=image.size; target=float(settings['size'])/100
    protection=settings.get('placementMode','discretion')=='protection'
    importance=np.maximum(analysis['sal'],0).copy()
    gh,gw=importance.shape
    for fx,fy,fw,fh in analysis['faces']:
        importance[max(0,int(fy*gh)):min(gh,int((fy+fh)*gh)),max(0,int(fx*gw)):min(gw,int((fx+fw)*gw))]+=2
    importance={'shape':importance.shape,'cols':np.r_[0,np.cumsum(importance.sum(axis=0))],'rows':np.r_[0,np.cumsum(importance.sum(axis=1))]}
    candidates=[]
    for li,logo in enumerate(logos):
        if li in settings.get('excludeVariants',[]):continue
        rgba=np.array(logo.resize((100,max(1,round(100*logo.height/logo.width)))))
        mask=rgba[:,:,3]>30
        if not mask.any(): continue
        lum=(rgba[:,:,:3]@np.array([.2126,.7152,.0722]))/255
        for scale in (1.,.85,.7):
            rw=min(.4,target*scale); rh=rw*iw/ih*logo.height/logo.width
            if rh>.22: rw*=.22/rh; rh=.22
            mx=.025*min(iw,ih)/iw; my=.025*min(iw,ih)/ih
            positions=[]
            for anchor in ('br','bl','tr','tl','bc','tc','ml','mr'):
                x=mx if anchor.endswith('l') else (1-rw-mx if anchor.endswith('r') else (1-rw)/2)
                y=my if anchor.startswith('t') else (1-rh-my if anchor.startswith('b') else (1-rh)/2)
                positions.append((anchor,x,y))
            if protection:
                for cx in (.22,.36,.5,.64,.78):
                    for cy in (.26,.42,.58,.74):
                        positions.append(('interior',max(mx,min(1-rw-mx,cx-rw/2)),max(my,min(1-rh-my,cy-rh/2))))
            for anchor,x,y in positions:
                rect=[x,y,rw,rh]
                max_face=max([overlap(rect,f)/max(1e-8,rw*rh) for f in analysis['faces']]+[0])
                gh,gw=analysis['gray'].shape
                x0,x1=max(0,int(x*gw)),min(gw,max(1,int((x+rw)*gw)))
                y0,y1=max(0,int(y*gh)),min(gh,max(1,int((y+rh)*gh)))
                patch=analysis['gray'][y0:y1,x0:x1]
                if patch.size==0: continue
                bg=cv2.resize(patch,(lum.shape[1],lum.shape[0]))
                # Composite luminance uses actual opacity rather than assuming opaque white.
                alpha=rgba[:,:,3]/255.*float(settings['opacity'])/100
                composite=bg*(1-alpha)+lum*alpha
                contrast=float(np.mean((np.maximum(bg,composite)[mask]+.05)/(np.minimum(bg,composite)[mask]+.05)))
                sal=float(np.mean(analysis['sal'][y0:y1,x0:x1])); edge=float(np.mean(analysis['edges'][y0:y1,x0:x1]))
                preference=.16 if anchor==settings['anchor'] else 0
                score=min(contrast,7)/7-sal*.65-edge*.7-max_face*20+preference-(1-scale)*.4
                area_loss,subject_loss=crop_cost(rect,importance) if protection else (min(x+rw,1-x,y+rh,1-y),0)
                if protection:score+=area_loss*1.8+subject_loss*.9
                weak_crop=protection and area_loss<.20
                reason='Visage proche du logo' if max_face>0 else ('Contraste faible' if contrast<1.65 else ('Zone riche en détails' if sal>.48 else ('Recadrage facile : à vérifier' if weak_crop else ('Placement intérieur protecteur' if protection else 'Placement équilibré'))))
                candidates.append((score,{'x':x,'y':y,'w':rw,'h':rh,'variant':li,'anchor':anchor,'contrast':round(contrast,2),'faceOverlap':max_face,'cropAreaLoss':round(area_loss,4),'review':max_face>0 or contrast<1.65 or sal>.48 or weak_crop,'reason':reason}))
    if not candidates: raise ValueError('Le logo est entièrement transparent.')
    clear=[candidate for candidate in candidates if candidate[1]['faceOverlap']==0]
    pool=clear or candidates
    if protection:
        balanced=[c for c in pool if not c[1]['review']]
        if balanced:pool=balanced
    return max(pool,key=lambda a:a[0])[1]

def stamp(image, logo, plan, opacity):
    image=image.copy().convert('RGBA')
    w=max(1,round(plan['w']*image.width)); h=max(1,round(w*logo.height/logo.width))
    mark=logo.resize((w,h),Image.Resampling.LANCZOS).copy()
    mark.putalpha(mark.getchannel('A').point(lambda a:round(a*opacity/100)))
    x=max(0,min(image.width-w,round(plan['x']*image.width))); y=max(0,min(image.height-h,round(plan['y']*image.height)))
    image.alpha_composite(mark,(x,y))
    return image.convert('RGB')

class Studio:
    def __init__(self,data):
        self.data=Path(data); self.data.mkdir(parents=True,exist_ok=True)
        (self.data/'logos').mkdir(exist_ok=True)
        self.db=sqlite3.connect(self.data/'atelier.sqlite',check_same_thread=False)
        self.db.execute('PRAGMA journal_mode=WAL')
        self.db.execute('CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY,value TEXT)')
        self.db.execute('CREATE TABLE IF NOT EXISTS registry (token TEXT PRIMARY KEY,creator TEXT,photo TEXT,hash TEXT,created TEXT)')
        row=self.db.execute("SELECT value FROM state WHERE key='project'").fetchone()
        saved=json.loads(row[0]) if row else {}
        self.settings=saved.get('settings',{'size':9,'opacity':92,'anchor':'br','invisible':False,'creator':'','format':'jpeg','quality':95,'metadata':True,'placementMode':'negative-space'})
        self.photos=saved.get('photos',[]);self.import_root=saved.get('importRoot') or (str(Path(self.photos[0]['path']).parent) if self.photos else None);self.logo_paths=saved.get('logos',[])
        self.logos=[]
        for p in self.logo_paths:
            if Path(p).is_file():
                with Image.open(p) as im:self.logos.append(im.convert('RGBA'))
        if len(self.logos)!=len(self.logo_paths):self.logos=[];self.logo_paths=[]
        self.logo_labels=saved.get('logoLabels',['Principale','Alternative'][:len(self.logos)])
        self.logo_auto=saved.get('logoAuto',[True]*len(self.logos))
        self.brand_name=saved.get('brandName','Kit personnalisé');self.active_kit_id=saved.get('activeKitId');self._brand_library=None
        self.job=saved.get('job',{'kind':'idle','status':'idle','done':0,'total':0,'errors':[]})
        interrupted_analysis=self.job.get('kind')=='analyse' and self.job.get('status')=='running'
        if self.job.get('status')=='running':self.job['status']='cancelled'
        self.lock=threading.RLock();self.stop=threading.Event();self.rev=1;self.tm=None;self.tm_lock=threading.Lock()
        self.preview={};self.analysis_cache={}
        self.trust_ready=(ROOT/'engine'/'trustmark-ready.json').exists()
        # Apply smaller presets on reopening; never modify an interrupted export.
        interrupted_export=self.job.get('kind')=='export' and self.job.get('status') in ('cancelled','partial','failed')
        initial_changes={}
        if saved and saved.get('sizePresetVersion',1)<2 and not interrupted_export:
            smaller={11:6,15:9,21:13}.get(self.settings.get('size'))
            if smaller is not None:initial_changes['size']=smaller
        if saved and 'placementMode' not in self.settings and not interrupted_export:initial_changes['placementMode']='protection'
        if initial_changes:self.update_settings({'changes':initial_changes})
        elif interrupted_analysis and any(p.get('pending') for p in self.photos):
            self.update_settings({'changes':{'size':self.settings['size']}})

    def save(self):
        with self.lock:
            self.rev+=1
            payload={'settings':self.settings,'photos':self.photos,'logos':self.logo_paths,'job':self.job,'logoLabels':self.logo_labels,'logoAuto':self.logo_auto,'brandName':self.brand_name,'sizePresetVersion':2,'activeKitId':self.active_kit_id,'importRoot':self.import_root}
            self.db.execute('INSERT OR REPLACE INTO state VALUES (?,?)',('project',json.dumps(payload,ensure_ascii=False)))
            self.db.commit()

    def busy(self):return self.job.get('status')=='running'

    def ensure_free(self):
        if self.busy():raise ValueError('Un traitement est en cours. Attendez ou annulez-le.')

    def state(self,p):
        with self.lock:
            known=p.get('photoVersions',{})
            thumbnails_missing=any(known.get(x['id'])!=x.get('version',0) for x in self.photos)
            out={'revision':self.rev,'job':copy.deepcopy(self.job),'changed':p.get('revision')!=self.rev or thumbnails_missing,'trustReady':self.trust_ready}
            if not out['changed']:return out
            photos=copy.deepcopy(self.photos);settings=self.settings.copy();logos=list(self.logos)
            paths=list(self.logo_paths);labels=list(self.logo_labels);automatic=list(self.logo_auto);brand_name=self.brand_name;active_kit_id=self.active_kit_id
        # No image decoding while holding the project lock: analysis can save its progress.
        out.update(settings=settings,brandName=brand_name,activeKitId=active_kit_id,defaultExportDir=self.default_export_dir(),logos=[{'name':Path(x).name,'label':labels[i] if i<len(labels) else f'Variante {i+1}','automatic':automatic[i] if i<len(automatic) else True,'preview':data_uri(im,240)} for i,(x,im) in enumerate(zip(paths,logos))])
        out['photos']=[];budget=12
        for entry in photos:
            if known.get(entry['id'])!=entry.get('version',0) and budget>0:
                key=(entry['id'],entry.get('version',0))
                if key not in self.preview:
                    try:
                        im,_,_=read_image(entry['path'],max_size=660)
                        base=data_uri(im)
                        if logos and entry.get('plan'):im=stamp(im,logos[entry['plan']['variant']],entry['plan'],settings['opacity'])
                        self.preview[key]=(data_uri(im),base)
                    except Exception:self.preview[key]=('','')
                entry['preview'],entry['original']=self.preview[key];budget-=1
            out['photos'].append(entry)
        return out

    def launch(self,kind,total,fn,output=''):
        with self.lock:
            self.ensure_free();self.stop.clear()
            self.job={'kind':kind,'status':'running','done':0,'total':total,'errors':[],'output':output}
            self.save()
        def run():
            try:
                fn()
                with self.lock:self.job['status']='cancelled' if self.stop.is_set() else ('partial' if self.job['errors'] else 'done')
            except Exception as e:
                with self.lock:self.job['errors'].append(str(e));self.job['status']='failed'
                import traceback;traceback.print_exc(file=sys.stderr)
            finally:self.save()
        threading.Thread(target=run,daemon=True).start()
        return {'started':True}

    def process_photo(self,photo):
        with Image.open(photo['path']) as header:
            full_size=header.size
            if header.getexif().get(274) in (5,6,7,8):full_size=full_size[::-1]
        im,_,_=read_image(photo['path'],max_size=900)
        analysis=analyse(im)
        if self.logos:
            if not photo.get('manual'):
                placement_settings={**self.settings,'excludeVariants':[i for i,automatic in enumerate(self.logo_auto) if not automatic]}
                result=place(im,analysis,self.logos,placement_settings)
                photo['review']=result['review'];photo['reason']=result['reason']
                photo['plan']=result if result.get('approved',True) else None
                photo['placementPolicy']=result.get('policy',self.settings.get('placementMode','discretion'))
            else:
                photo['plan']['variant']=min(photo['plan']['variant'],len(self.logos)-1)
                logo=self.logos[photo['plan']['variant']]
                photo['plan']['h']=photo['plan']['w']*full_size[0]/full_size[1]*logo.height/logo.width
                if photo['plan']['h']>.8:
                    photo['plan']['w']*=.8/photo['plan']['h'];photo['plan']['h']=.8
                photo['plan']['y']=max(0,min(1-photo['plan']['h'],photo['plan']['y']))
        else:photo.update(review=True,reason='Ajoutez votre logo')
        photo['faces']=analysis['faces'];photo['width'],photo['height']=full_size
        photo['pending']=False
        photo['version']=photo.get('version',0)+1

    def import_photos(self,p):
        self.ensure_free();files=[];skipped=[]
        for raw in p.get('paths',[]):
            path=Path(raw).resolve()
            if path.is_dir():files.extend(sorted(x for x in path.rglob('*') if x.suffix.lower() in ('.jpg','.jpeg','.png') and not any(part.casefold()=='resultat' for part in x.relative_to(path).parts[:-1])))
            elif path.suffix.lower() in ('.jpg','.jpeg','.png'):files.append(path)
            else:skipped.append(path.name+' : format non pris en charge')
        if files and not self.photos:
            roots=p.get('paths',[])
            self.import_root=str(Path(roots[0]).resolve()) if len(roots)==1 and Path(roots[0]).is_dir() else str(Path(files[0]).resolve().parent)
        known={x['path'] for x in self.photos};files=list(dict.fromkeys(str(x) for x in files if str(x) not in known))
        if not files:return {'started':False,'message':'Aucune nouvelle photo JPEG ou PNG.'}
        def run():
            self.job['errors'].extend(skipped)
            for path in files:
                if self.stop.is_set():break
                photo={'id':uuid.uuid4().hex,'path':path,'name':Path(path).name,'manual':False,'review':False,'plan':None}
                try:
                    self.process_photo(photo)
                    with self.lock:self.photos.append(photo)
                except Exception as e:
                    with self.lock:self.job['errors'].append(f'{Path(path).name} : {e}')
                with self.lock:self.job['done']+=1;self.save()
        return self.launch('import',len(files),run)

    def update_settings(self,p):
        self.ensure_free()
        changes=p.get('changes',{})
        allowed={'size','opacity','anchor','invisible','creator','format','quality','metadata','placementMode'}
        if set(changes)-allowed:raise ValueError('Réglage inconnu.')
        new={**self.settings,**changes}
        if not 5<=float(new['size'])<=30 or not 25<=float(new['opacity'])<=100:raise ValueError('Taille ou opacité invalide.')
        if new['anchor'] not in ['br','bl','tr','tl','bc','tc','ml','mr']:raise ValueError('Position invalide.')
        if new.get('placementMode','discretion') not in ['protection','discretion','aesthetic','negative-space']:raise ValueError('Mode de placement invalide.')
        if new['format'] not in ['jpeg','png'] or not 70<=int(new['quality'])<=100:raise ValueError('Export invalide.')
        new['creator']=str(new['creator'])[:180]
        if new['invisible'] and not self.trust_ready:raise ValueError('Le moteur TrustMark n’est pas encore disponible.')
        if p.get('brandKit'):
            kit=self.brand_library().get(p['brandKit'])
            prepared=[]
            for source in kit['paths']:
                with Image.open(source) as image:prepared.append(image.convert('RGBA'))
            old_labels=list(self.logo_labels)
            self.logos=prepared;self.logo_paths=list(kit['paths']);self.logo_labels=list(kit['labels']);self.logo_auto=list(kit['automatic']);self.brand_name=kit['name'];self.active_kit_id=kit['id']
            for photo in self.photos:
                if photo.get('manual') and photo.get('plan'):
                    old=old_labels[min(photo['plan']['variant'],len(old_labels)-1)] if old_labels else ''
                    photo['plan']['variant']=self.logo_labels.index(old) if old in self.logo_labels else next((i for i,label in enumerate(self.logo_labels) if label in ('Couleur','Sans fond')),0)
                    photo['review']=True;photo['reason']='Vérifier le nouveau logo';photo['userValidated']=False
        if p.get('preset'):
            if p['preset']!='abidjan-media':raise ValueError('Kit de marque inconnu.')
            source=ROOT/'public'/'kits'/'abidjan-media'/'logo-source.png'
            with Image.open(source) as original:color=original.convert('RGBA')
            color=color.crop(color.getbbox())
            alpha=color.getchannel('A')
            normal=Image.new('RGBA',color.size,'white');normal.alpha_composite(color)
            white=Image.new('RGBA',color.size,'white');white.putalpha(alpha)
            black=Image.new('RGBA',color.size,'black');black.putalpha(alpha)
            self.logos=[normal,color,white,black];self.logo_paths=[]
            self.logo_labels=['Normal','Sans fond','Blanc','Noir'];self.logo_auto=[False,True,True,True]
            self.brand_name='Abidjan Media & Co';self.active_kit_id='abidjan-media'
            kit_dir=self.data/'logos'/('abidjan-media-'+secrets.token_hex(4));kit_dir.mkdir()
            for name,im in zip(['normal','sans-fond','blanc','noir'],self.logos):
                stored=kit_dir/f'abidjan-media-{name}.png';im.save(stored);self.logo_paths.append(str(stored))
            if not new['creator'].strip():new['creator']='Abidjan Media & Co'
        if p.get('logo'):
            logo_path=Path(p['logo']).resolve()
            with Image.open(logo_path) as src:
                if src.format!='PNG':raise ValueError('Utilisez un logo PNG, de préférence transparent.')
                src.load();im=src.convert('RGBA')
            bbox=im.getbbox()
            if not bbox:raise ValueError('Ce logo est entièrement transparent.')
            im=im.crop(bbox);im.thumbnail((2400,2400))
            stored=self.data/'logos'/f'{uuid.uuid4().hex}.png';im.save(stored)
            slot=p.get('slot',0)
            if not isinstance(slot,int) or slot<0 or slot>max(1,len(self.logos)-1):raise ValueError('Variante inconnue.')
            if slot>len(self.logos):raise ValueError('Ajoutez le logo principal d’abord.')
            if slot<len(self.logos):self.logos[slot]=im;self.logo_paths[slot]=str(stored)
            else:
                self.logos.append(im);self.logo_paths.append(str(stored))
                self.logo_labels.append('Principale' if slot==0 else 'Alternative');self.logo_auto.append(True)
            self.logo_auto[slot]=True;self.brand_name='Kit personnalisé';self.active_kit_id=None
        self.settings=new
        reanalyse=bool(p.get('logo') or p.get('preset') or p.get('brandKit') or {'size','opacity','anchor','placementMode'}&set(changes) or p.get('reset'))
        if not reanalyse or not self.photos:self.save();return {'started':False}
        for photo in self.photos:photo['pending']=True
        if p.get('reset'):
            for photo in self.photos:photo['manual']=False
        def run():
            for photo in self.photos:
                if self.stop.is_set():break
                try:
                    self.process_photo(photo)
                except Exception as e:self.job['errors'].append(f"{photo['name']} : {e}")
                with self.lock:self.job['done']+=1;self.save()
        return self.launch('analyse',len(self.photos),run)

    def update_photo(self,p):
        self.ensure_free()
        photo=next(x for x in self.photos if x['id']==p['id'])
        plan=copy.deepcopy(photo['plan'])
        if not plan:
            if not self.logos:raise ValueError('Ajoutez un logo avant de régler cette photo.')
            plan={'x':.04,'y':.88,'w':.09,'h':.05,'variant':0,'anchor':'manual','contrast':0,'review':False,'reason':'Validée manuellement'}
        for k in ('x','y','w','variant'):
            if k in p:plan[k]=p[k]
        if not isinstance(plan['variant'],int) or not 0<=plan['variant']<len(self.logos):raise ValueError('Variante invalide.')
        w=float(plan['w'])
        if not np.isfinite(w) or not .02<=w<=.5:raise ValueError('Taille invalide.')
        logo=self.logos[plan['variant']]
        plan['h']=w*photo['width']/photo['height']*logo.height/logo.width
        if plan['h']>.8:plan['w']*=.8/plan['h'];plan['h']=.8
        for k,limit in [('x',1-plan['w']),('y',1-plan['h'])]:
            v=float(plan[k]);
            if not np.isfinite(v):raise ValueError('Position invalide.')
            plan[k]=max(0,min(limit,v))
        photo.update(plan=plan,manual=True,review=False,reason='Validée manuellement',version=photo.get('version',0)+1)
        self.save();return True

    def apply_review(self,p):
        self.ensure_free()
        doc=json.loads(Path(p['path']).read_text('utf-8-sig'))
        canonical=json.loads((ROOT/'engine'/'reviews'/'negative-space-v2.json').read_text('utf-8'))
        if doc.get('policy')!='negative-space-v2':raise ValueError('Version de comparaison inconnue.')
        approved=doc.get('photos',[]);expected={x['id']:x for x in canonical['photos']}
        if len(approved)!=12 or len({x['id'] for x in approved})!=12 or {x['id'] for x in approved}!=set(expected):raise ValueError('La validation doit contenir les 12 photos de la comparaison.')
        photos={x['id']:x for x in self.photos};updates=[]
        for choice in approved:
            if choice.get('status')!='valid':raise ValueError('Toutes les photos doivent être validées avant application au lot.')
            photo=photos.get(choice['id']);reference=expected[choice['id']]
            if photo is None or photo['name']!=choice['filename']:raise ValueError('Une photo validée ne correspond plus au projet.')
            index=choice.get('option')
            if not isinstance(index,int) or not 0<=index<len(reference['options']):raise ValueError('Proposition inconnue.')
            plan=reference['options'][index]
            if plan['family']!='interior':raise ValueError('Cette application du lot attend les choix intérieurs B validés.')
            for key in ('x','y','w','h','variant'):
                if abs(float(choice['plan'][key])-float(plan[key]))>1e-8:raise ValueError('Le placement diffère de la proposition présentée.')
            if plan['variant']>=len(self.logos):raise ValueError('Kit de marque incompatible.')
            updates.append((photo,copy.deepcopy(plan)))
        for photo,plan in updates:
            photo.update(plan=plan,manual=True,review=False,pending=False,reason='Espace négatif validé',placementPolicy='negative-space-v2',userValidated=True,version=photo.get('version',0)+1)
        self.save()
        return self.update_settings({'changes':{'placementMode':'negative-space'}})

    def trustmark(self):
        if not self.trust_ready:raise ValueError('TrustMark indisponible.')
        with self.tm_lock:
            if self.tm is None:
                with contextlib.redirect_stdout(sys.stderr):
                    import torch
                    from trustmark import TrustMark
                    from trustmark.trustmark import MODEL_CHECKSUMS
                    class OfflineTrustMark(TrustMark):
                        def check_and_download(self,filename):
                            path=Path(filename)
                            if not path.is_file() or hashlib.md5(path.read_bytes()).hexdigest()!=MODEL_CHECKSUMS[path.name]:
                                raise RuntimeError('Modèle TrustMark local absent ou invalide. Réinstallez cette version de Profoto.')
                    torch.set_num_threads(2)
                    self.tm=OfflineTrustMark(verbose=False,model_type='Q',encoding_type=TrustMark.Encoding.BCH_SUPER,loadRemover=False,device='cpu')
                    if self.tm.encoder is None or self.tm.decoder is None:
                        self.tm=None
                        raise RuntimeError('Les modèles TrustMark locaux ne peuvent pas être chargés.')
            return self.tm

    def default_export_dir(self):
        if not self.photos or not self.import_root:return ''
        return str(Path(self.import_root)/'resultat')

    def export(self,p):
        self.ensure_free()
        if not self.photos or not self.logos:raise ValueError('Ajoutez des photos et un logo.')
        if any(not x.get('plan') or x.get('pending') for x in self.photos):raise ValueError('Certaines photos attendent une analyse ou un placement manuel validé. Vérifiez le filtre À vérifier.')
        if self.settings['invisible'] and not self.settings['creator'].strip():raise ValueError('Renseignez le créateur pour la signature invisible.')
        settings=copy.deepcopy(self.settings);photos=copy.deepcopy(self.photos);logos=[x.copy() for x in self.logos]
        signature=hashlib.sha256(json.dumps([settings,photos,self.logo_paths],sort_keys=True).encode()).hexdigest()
        destination=p.get('directory') or self.default_export_dir()
        if not destination:raise ValueError('Chargez des photos ou choisissez un dossier de destination.')
        parent=Path(destination).resolve()
        if str(parent)==str(Path(self.default_export_dir()).resolve()):parent.mkdir(parents=True,exist_ok=True)
        if not parent.is_dir():raise ValueError('Choisissez un dossier de destination existant.')
        output=None;manifest=None
        if p.get('resume') and self.job.get('output'):
            folder=Path(self.job['output'])
            try:
                m=json.loads((folder/'export-session.json').read_text('utf-8'))
                if m['signature']==signature:output=folder;manifest=m
                else:raise ValueError('Les réglages ont changé. Lancez un nouvel export.')
            except FileNotFoundError:raise ValueError('La session à reprendre est introuvable.')
        if output is None:
            output=parent/f"Profoto_{datetime.now():%Y%m%d_%H%M%S}_{secrets.token_hex(2)}";output.mkdir()
            manifest={'signature':signature,'files':{},'completed':{},'creator':settings['creator'],'invisible':settings['invisible']}
        def save_manifest():
            temp=output/'export-session.tmp'
            temp.write_text(json.dumps(manifest,ensure_ascii=False,indent=2),'utf-8');os.replace(temp,output/'export-session.json')
        save_manifest()
        def run():
            tm=self.trustmark() if settings['invisible'] else None
            for photo in photos:
                if self.stop.is_set():break
                key=photo['id'];ext='jpg' if settings['format']=='jpeg' else 'png'
                name=manifest['files'].setdefault(key,f"{Path(photo['name']).stem}_signe_{key[:8]}.{ext}")
                dest=output/name;temp=output/(name+'.tmp')
                try:
                    if key in manifest['completed'] and dest.is_file():
                        # Resume skips only an unchanged, successfully written output.
                        if hashlib.sha256(dest.read_bytes()).hexdigest()==manifest['completed'][key]:
                            with self.lock:self.job['done']+=1;self.save()
                            continue
                        raise ValueError('La copie exportée a changé : lancez un nouvel export pour la conserver.')
                    if dest.exists():raise ValueError('Ce fichier existe déjà ; aucun écrasement effectué.')
                    im,exif,icc=read_image(photo['path'])
                    im=stamp(im,logos[photo['plan']['variant']],photo['plan'],settings['opacity'])
                    if tm:
                        capacity=tm.schemaCapacity();token=format(secrets.randbits(capacity),f'0{capacity}b')
                        with contextlib.redirect_stdout(sys.stderr):im=tm.encode(im,token,MODE='binary')
                        with self.lock:
                            self.db.execute('INSERT INTO registry VALUES (?,?,?,?,?)',(token,settings['creator'],photo['name'],fingerprint(im),datetime.now().isoformat()));self.db.commit()
                    kwargs={}
                    if settings['metadata'] and exif:kwargs['exif']=exif
                    if icc:kwargs['icc_profile']=icc
                    if ext=='jpg':im.save(temp,'JPEG',quality=settings['quality'],subsampling=0,**kwargs)
                    else:im.save(temp,'PNG',**kwargs)
                    if tm:
                        check,_,_=read_image(temp)
                        with contextlib.redirect_stdout(sys.stderr):decoded,present,_=tm.decode(check,MODE='binary')
                        if not present or decoded!=token:raise ValueError('Signature invisible illisible après export. Essayez PNG ou une qualité JPEG supérieure.')
                    # Hard link is atomic and refuses an existing destination.
                    os.link(temp,dest);temp.unlink()
                    manifest['completed'][key]=hashlib.sha256(dest.read_bytes()).hexdigest();save_manifest()
                except Exception as e:
                    if temp.exists():temp.unlink()
                    with self.lock:self.job['errors'].append(f"{photo['name']} : {e}")
                with self.lock:self.job['done']+=1;self.save()
        return self.launch('export',len(photos),run,str(output))

    def identify(self,p):
        self.ensure_free();im,_,_=read_image(p['path'])
        with contextlib.redirect_stdout(sys.stderr):token,present,_=self.trustmark().decode(im,MODE='binary')
        if not present:return {'status':'absent'}
        with self.lock:row=self.db.execute('SELECT creator,photo,hash,created FROM registry WHERE token=?',(token,)).fetchone()
        if not row:return {'status':'unknown','identifier':hex(int(token,2))[2:]}
        f=fingerprint(im);distance=sum(a!=b for a,b in zip(f,row[2]))
        return {'status':'known','creator':row[0],'photo':row[1],'created':row[3],'match':distance<=15,'distance':distance,'identifier':hex(int(token,2))[2:]}

    def brand_library(self):
        if self._brand_library is None:
            import importlib.util
            spec=importlib.util.spec_from_file_location('brand_kits',ROOT/'engine'/'brand_kits.py')
            module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
            self._brand_library=module.BrandLibrary(self,ROOT)
        return self._brand_library

    def retouch(self):
        # Loaded from disk like gallery_assets: the retouch module evolves without rebuilding the engine.
        if getattr(self,'_retouch',None) is None:
            import importlib.util
            spec=importlib.util.spec_from_file_location('profoto_retouch',ROOT/'engine'/'retouch.py')
            module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
            self._retouch=module.Retouch(self.data/'retouche',ROOT)
        return self._retouch

    def dispatch(self,method,p):
        if method.startswith('retouch_'):return self.retouch().dispatch(method,p)
        if method.startswith('brands_'):return self.brand_library().dispatch(method,p)
        if method=='gallery_assets':
            import importlib.util
            spec=importlib.util.spec_from_file_location('gallery_assets',ROOT/'engine'/'gallery_assets.py')
            module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
            return module.prepare(p)
        if method=='state':return self.state(p)
        if method=='import':return self.import_photos(p)
        if method=='settings':return self.update_settings(p)
        if method=='photo':return self.update_photo(p)
        if method=='apply_review':return self.apply_review(p)
        if method=='export':return self.export(p)
        if method=='identify':return self.identify(p)
        if method=='cancel':self.stop.set();return True
        if method=='clear':
            self.ensure_free();self.photos=[];self.import_root=None;self.preview={};self.save();return True
        if method=='remove':
            self.ensure_free();self.photos=[x for x in self.photos if x['id']!=p['id']];self.save();return True
        if method=='registry_export':
            self.ensure_free()
            target=Path(p['directory'])/f'registre_signe_{secrets.token_hex(4)}.json'
            rows=self.db.execute('SELECT * FROM registry').fetchall()
            target.write_text(json.dumps({'version':1,'entries':rows},ensure_ascii=False,indent=2),'utf-8')
            return str(target)
        if method=='registry_import':
            self.ensure_free();doc=json.loads(Path(p['path']).read_text('utf-8'))
            if doc.get('version')!=1:raise ValueError('Format de registre inconnu.')
            rows=doc['entries']
            for row in rows:
                if len(row)!=5 or len(row[0])!=40 or set(row[0])-{'0','1'}:raise ValueError('Registre invalide.')
            self.db.executemany('INSERT OR IGNORE INTO registry VALUES (?,?,?,?,?)',rows);self.db.commit()
            return len(rows)
        raise ValueError('Action inconnue.')

def main():
    for stream in (sys.stdin,sys.stdout,sys.stderr):
        if hasattr(stream,'reconfigure'):stream.reconfigure(encoding='utf-8')
    protocol_out=sys.stdout
    parser=argparse.ArgumentParser();parser.add_argument('--data',required=True);args=parser.parse_args()
    studio=Studio(args.data)
    for line in sys.stdin:
        try:
            request=json.loads(line);result=studio.dispatch(request['method'],request.get('params') or {})
            response={'id':request['id'],'result':result}
        except Exception as e:
            response={'id':request.get('id') if 'request' in locals() else None,'error':str(e)}
        print(json.dumps(response,ensure_ascii=False),file=protocol_out,flush=True)

if __name__=='__main__':main()
