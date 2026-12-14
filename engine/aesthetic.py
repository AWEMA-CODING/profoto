"""Photo-first placement. Safety constraints cannot be offset by crop resistance."""
from pathlib import Path
import threading
import cv2
import numpy as np

_net=None
_lock=threading.Lock()

def person_regions(image,model_path):
    global _net
    rgb=np.asarray(image.convert('RGB'))
    def infer(a):
        small=cv2.resize(a,(192,192)).astype(np.float32)/127.5-1
        blob=cv2.dnn.blobFromImage(small)
        _net.setInput(blob)
        prediction=_net.forward()[0]
        return (prediction[1]>prediction[0]).astype(np.uint8)
    with _lock:
        if _net is None:_net=cv2.dnn.readNet(str(model_path))
        # Two orientations reduce omissions on profiles and asymmetric stage lighting.
        raw=np.maximum(infer(rgb),np.fliplr(infer(np.fliplr(rgb).copy())))
    mask=cv2.resize(raw,(image.width,image.height),interpolation=cv2.INTER_NEAREST)
    radius=max(3,int(min(image.size)*.018))
    mask=cv2.dilate(mask,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(radius*2+1,radius*2+1)))
    return mask

def assess(image,analysis,model_path):
    gray=analysis['gray'];h,w=gray.shape
    try:
        people=person_regions(image,model_path)
        people=cv2.resize(people,(w,h),interpolation=cv2.INTER_NEAREST)
        segmentation_ok=True
    except Exception:
        people=np.zeros((h,w),np.uint8);segmentation_ok=False
    forbidden=people.copy()
    for x,y,rw,rh in analysis['faces']:
        forbidden[max(0,int(y*h)):min(h,int((y+rh)*h)),max(0,int(x*w)):min(w,int((x+rw)*w))]=1
    return {'forbidden':forbidden,'people':people,'segmentation_ok':segmentation_ok}

def candidates(image,analysis,logos,settings,assessment):
    iw,ih=image.size;gray=analysis['gray'];gh,gw=gray.shape
    forbidden=assessment['forbidden'];sal=analysis['sal'];edges=analysis['edges']
    if not assessment['segmentation_ok']:return []
    results=[]
    target=min(.09,float(settings['size'])/100)
    preferred=settings.get('anchor','br')
    for variant,logo in enumerate(logos):
        if variant in settings.get('excludeVariants',[]):continue
        sample=np.array(logo.resize((100,max(1,round(100*logo.height/logo.width)))))
        alpha=sample[:,:,3]/255.*settings['opacity']/100
        core=sample[:,:,3]>180
        if not core.any():continue
        lum=sample[:,:,:3]@np.array([.2126,.7152,.0722])/255.
        for scale in (1.,.85,.7):
            rw=max(.06,target*scale)
            if rw>target+.00001:rw=target
            rh=rw*iw/ih*logo.height/logo.width
            if rh>.16:continue
            for inset in (.025,.05,.08):
                mx=inset*min(iw,ih)/iw;my=inset*min(iw,ih)/ih
                positions=[]
                for anchor in ('br','bl','tr','tl','bc','tc','ml','mr'):
                    x=mx if anchor.endswith('l') else (1-rw-mx if anchor.endswith('r') else (1-rw)/2)
                    y=my if anchor.startswith('t') else (1-rh-my if anchor.startswith('b') else (1-rh)/2)
                    positions.append((anchor,x,y))
                # Additional positions remain in the peripheral band, never a central grid.
                for fraction in (.22,.38,.62,.78):
                    positions.extend([('ml',mx,fraction-rh/2),('mr',1-rw-mx,fraction-rh/2),('tc',fraction-rw/2,my),('bc',fraction-rw/2,1-rh-my)])
                for anchor,x,y in positions:
                    x0,x1=int(x*gw),min(gw,int(np.ceil((x+rw)*gw)))
                    y0,y1=int(y*gh),min(gh,int(np.ceil((y+rh)*gh)))
                    if x0<0 or y0<0 or x1<=x0 or y1<=y0:continue
                    region=forbidden[y0:y1,x0:x1]
                    coverage=float(region.mean())
                    if coverage>.003:continue  # hard veto, including a small incursion on a person
                    patch=gray[y0:y1,x0:x1]
                    detail=edges[y0:y1,x0:x1];attention=sal[y0:y1,x0:x1]
                    high_detail=float(np.mean(detail>.25));salient=float(np.mean(attention>.65))
                    if high_detail>.20 or salient>.10:continue
                    bg=cv2.resize(patch,(lum.shape[1],lum.shape[0]))
                    composite=bg*(1-alpha)+lum*alpha
                    ratios=(np.maximum(bg,composite)[core]+.05)/(np.minimum(bg,composite)[core]+.05)
                    contrast=float(np.mean(ratios));weak=float(np.quantile(ratios,.1))
                    # A readable orange component must not hide unreadable blue lettering.
                    if contrast<2.2 or weak<1.8:continue
                    quiet=float(np.mean(detail))*.5+float(np.std(patch))*.3+float(np.mean(attention))*.2
                    # Lexicographic: composition/readability first; crop loss is LAST.
                    corner=anchor in ('br','bl','tr','tl')
                    zone=0 if corner else 1
                    quiet_band=int(quiet/.035)
                    coherence=0 if anchor==preferred else (1 if anchor.startswith('b') else 2)
                    readability=max(0,3-contrast)
                    size_penalty=abs(rw-target)
                    crop_loss=min(x+rw,1-x,y+rh,1-y)
                    rank=(zone,quiet_band,coherence,round(readability,1),round(size_penalty,3),inset,round(quiet,3),-round(crop_loss,3))
                    plan={'x':float(x),'y':float(y),'w':float(rw),'h':float(rh),'variant':variant,'anchor':anchor,'contrast':round(contrast,2),'personOverlap':round(coverage,5),'faceOverlap':0,'cropAreaLoss':round(crop_loss,4),'review':False,'approved':True,'policy':'aesthetic-v1','reason':'Fond calme, sujet préservé','rank':list(rank)}
                    results.append((rank,plan))
    results.sort(key=lambda p:p[0])
    unique=[]
    for _,plan in results:
        if any(abs(plan['x']-q['x'])<.07 and abs(plan['y']-q['y'])<.07 for q in unique):continue
        unique.append(plan)
        if len(unique)==3:break
    return unique

def place_aesthetic(image,analysis,logos,settings,model_path):
    assessment=assess(image,analysis,model_path)
    options=candidates(image,analysis,logos,settings,assessment)
    if not options:
        return {'approved':False,'review':True,'policy':'aesthetic-v1','reason':'Aucun placement automatique suffisamment sûr : validation nécessaire','alternatives':[]}
    return {**options[0],'alternatives':options[1:]}
