from pathlib import Path
from PIL import Image, ImageOps, ImageDraw, ImageFont
import uuid,zipfile

# Aperçus affichés dans la galerie client. Les fichiers téléchargés (bouton « Télécharger », ZIP)
# et la vue agrandie d'une livraison utilisent toujours le fichier d'origine, jamais ces aperçus.
PROOF_EDGE=2048     # épreuves de sélection (avec filigrane)
FINAL_EDGE=2560     # vignettes des photos finales
PROOF_QUALITY=88
FINAL_QUALITY=92
# Vignettes de la grille : 13 fois plus légères que l'aperçu (≈ 60 Ko au lieu de ≈ 720 Ko), filigrane compris
# puisqu'elles sont tirées de l'aperçu. Les cases font au plus 320 px de haut : 720 px restent nets sur écran haute définition.
THUMB_EDGE=720
THUMB_QUALITY=80

def thumb_name(asset):return asset[:-4]+'-vignette.jpg'

def save_thumb(im,icc,target):
    t=im.copy();t.thumbnail((THUMB_EDGE,THUMB_EDGE),getattr(getattr(Image,'Resampling',Image),'LANCZOS'))
    options={'quality':THUMB_QUALITY,'optimize':True}
    if icc:options['icc_profile']=icc
    tmp=Path(str(target)+'.tmp');t.save(tmp,'JPEG',**options);tmp.replace(target)

def thumbs(items):
    # Galeries créées avant les vignettes : fabriquées à la demande depuis l'aperçu existant.
    done=[]
    for item in items:
        source,target=Path(item['source']),Path(item['target'])
        if target.exists():done.append(str(target));continue
        with Image.open(source) as opened:
            icc=opened.info.get('icc_profile');im=opened.convert('RGB') if opened.mode not in ('RGB',) else opened.copy()
        save_thumb(im,icc,target);done.append(str(target))
    return done

def preview(opened,edge):
    im=ImageOps.exif_transpose(opened)
    icc=opened.info.get('icc_profile') or im.info.get('icc_profile')
    if im.mode not in ('RGB','RGBA'):im=im.convert('RGB')
    if max(im.size)>edge:
        # Réduction en une seule passe Lanczos (sans « draft » JPEG ni pré-réduction rapide) pour garder la netteté.
        scale=edge/max(im.size)
        lanczos=getattr(getattr(Image,'Resampling',Image),'LANCZOS')
        im=im.resize((max(1,round(im.width*scale)),max(1,round(im.height*scale))),lanczos)
    return im,icc

def guest_zip(z):
    # Zip d'un invité : ses photos finales seulement, copiées octet pour octet ; écrit à côté puis renommé.
    target=Path(z['target']);target.parent.mkdir(parents=True,exist_ok=True)
    temp=target.with_name(target.name+'.tmp')
    with zipfile.ZipFile(temp,'w',compression=zipfile.ZIP_STORED) as archive:
        for f in z['files']:archive.write(f['source'],f['name'])
    temp.replace(target)
    return str(target)
def prepare(p):
    if 'thumbs' in p:return thumbs(p['thumbs'])
    if 'zip' in p:return guest_zip(p['zip'])
    target=Path(p['target']);target.mkdir(parents=True,exist_ok=True)
    final=bool(p.get('final'))
    files=[]
    for source in p['paths']:
        source=Path(source)
        if source.suffix.lower() not in ('.jpg','.jpeg','.png'):continue
        identifier=uuid.uuid4().hex
        with Image.open(source) as opened:
            im,icc=preview(opened,FINAL_EDGE if final else PROOF_EDGE)
            if im.mode=='RGBA':
                back=Image.new('RGB',im.size,(255,255,255));back.paste(im,mask=im.getchannel('A'));im=back
            if not final:
                layer=Image.new('RGBA',im.size);draw=ImageDraw.Draw(layer)
                font=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',max(16,im.width//38))
                text='PROFOTO • APERÇU • '+str(p.get('client','CLIENT'))[:40]
                for y in range(25,im.height, max(95,im.height//5)):
                    for x in range(-60,im.width,max(280,im.width//2)):
                        draw.text((x,y),text,font=font,fill=(255,255,255,120),stroke_width=1,stroke_fill=(0,0,0,90))
                im=Image.alpha_composite(im.convert('RGBA'),layer).convert('RGB')
            # Profil couleur conservé (sinon un fichier Adobe RGB paraît terne) et chrominance pleine (4:4:4).
            options={'quality':FINAL_QUALITY if final else PROOF_QUALITY,'subsampling':0,'optimize':True}
            if icc:options['icc_profile']=icc
            im.save(target/(identifier+'.jpg'),'JPEG',**options)
            save_thumb(im,icc,target/thumb_name(identifier+'.jpg'))
        files.append({'id':identifier,'name':source.name,'source':str(source),'asset':identifier+'.jpg'})
    if final:
        # Fichiers d'origine copiés tels quels, octet pour octet (aucune recompression).
        with zipfile.ZipFile(target/'livraison.zip','w',compression=zipfile.ZIP_STORED) as archive:
            for f in files:archive.write(f['source'],f['id'][:8]+'_'+f['name'])
    return files
