"""Find logo-sized negative spaces over the whole image, then diversify proposals."""
import cv2
import numpy as np
from aesthetic import candidates as border_candidates

def _integral(a):return cv2.integral(np.asarray(a,dtype=np.float64))
def _sum(a,x0,y0,x1,y1):return float(a[y1,x1]-a[y0,x1]-a[y1,x0]+a[y0,x0])

def negative_candidates(image,analysis,logos,settings,assessment,comparison=True):
    if not assessment['segmentation_ok']:return []
    gray=analysis['gray'];gh,gw=gray.shape;iw,ih=image.size
    forbidden=assessment['forbidden'];edges=analysis['edges'];sal=analysis['sal']
    occupied=(forbidden>0).astype(np.uint8)
    people_present=bool(occupied.any())
    distance=cv2.distanceTransform(1-occupied,cv2.DIST_L2,5)/min(gh,gw) if people_present else np.full_like(gray,1.)
    clutter=((occupied>0)|(edges>.20)|(sal>.60)).astype(np.uint8)
    room=cv2.distanceTransform(1-clutter,cv2.DIST_L2,5)/min(gh,gw)
    maps={key:_integral(a) for key,a in {'human':occupied,'edge':edges,'sal':sal,'gray':gray,'square':gray**2,'busy':edges>.25,'peak':sal>.65}.items()}
    # Dense coverage plus centers of connected quiet regions and local clearance maxima.
    quiet=((occupied==0)&(edges<.20)&(sal<.60)).astype(np.uint8)
    count,labels,stats,centroids=cv2.connectedComponentsWithStats(quiet,8)
    centers=[(float(cx/gw),float(cy/gh)) for (_,_,w,h,area),(cx,cy) in zip(stats[1:],centroids[1:]) if area>=gh*gw*.003]
    peaks=(room==cv2.dilate(room,np.ones((23,23),np.uint8)))&(room>.025)
    py,px=np.where(peaks)
    centers.extend((float(x/gw),float(y/gh)) for x,y in zip(px[::max(1,len(px)//80)],py[::max(1,len(py)//80)]))
    centers.extend((float(x),float(y)) for x in np.linspace(.05,.95,37) for y in np.linspace(.05,.95,37))
    target=min(.09,float(settings['size'])/100)
    template=next((l for i,l in enumerate(logos) if i not in settings.get('excludeVariants',[])),None)
    if template is None:return []
    logo_templates=[]
    for variant,logo in enumerate(logos):
        if variant in settings.get('excludeVariants',[]):continue
        sample=np.asarray(logo.resize((100,max(1,round(100*logo.height/logo.width)))))
        core=sample[:,:,3]>180
        if core.any():logo_templates.append((variant,sample[:,:,3]/255.*settings['opacity']/100,core,(sample[:,:,0]*.2126+sample[:,:,1]*.7152+sample[:,:,2]*.0722)/255.))
    groups={'interior':[],'near-subject':[]} if comparison else {'interior':[]}
    for rw in sorted(set(round(max(min(.06,target),target*s),5) for s in (1.,.85,.7)),reverse=True):
        rh=rw*iw/ih*template.height/template.width
        for cx,cy in centers:
            x,y=cx-rw/2,cy-rh/2
            if x<.02*min(iw,ih)/iw or y<.02*min(iw,ih)/ih or x+rw>1-.02*min(iw,ih)/iw or y+rh>1-.02*min(iw,ih)/ih:continue
            x0,y0=int(x*gw),int(y*gh);x1,y1=min(gw,int(np.ceil((x+rw)*gw))),min(gh,int(np.ceil((y+rh)*gh)))
            area=(x1-x0)*(y1-y0)
            if area<=0 or _sum(maps['human'],x0,y0,x1,y1)>0:continue
            if _sum(maps['busy'],x0,y0,x1,y1)/area>.20 or _sum(maps['peak'],x0,y0,x1,y1)/area>.10:continue
            gap=float(distance[y0:y1,x0:x1].min())
            if people_present and gap<.022:continue
            mean=_sum(maps['gray'],x0,y0,x1,y1)/area
            std=np.sqrt(max(0,_sum(maps['square'],x0,y0,x1,y1)/area-mean**2))
            texture=_sum(maps['edge'],x0,y0,x1,y1)/area
            attention=_sum(maps['sal'],x0,y0,x1,y1)/area
            quietness=.5*texture+.3*std+.2*attention
            clearance=float(room[min(gh-1,int(cy*gh)),min(gw-1,int(cx*gw))])
            frame_gap=min(x*iw,y*ih,(1-x-rw)*iw,(1-y-rh)*ih)/min(iw,ih)
            base={'x':x,'y':y,'w':rw,'h':rh,'gap':gap,'quietness':float(quietness),'room':clearance,'bounds':(x0,y0,x1,y1)}
            if frame_gap>=.10 and (not people_present or gap>=.05):
                # Roominess is measured from the scene, not proximity to a fixed anchor.
                score=quietness+.025/(.05+clearance)+abs(rw-target)*.6
                groups['interior'].append((float(score),base))
            if comparison and people_present and .022<=gap<=.14 and frame_gap>=.065:
                score=quietness+abs(gap-.065)*.6+abs(rw-target)*.6
                groups['near-subject'].append((float(score),base))
    evaluated={}
    for family,rows in groups.items():
        rows.sort(key=lambda p:p[0]);shortlist=[]
        for score,p in rows:
            if any(abs(p['x']-q['x'])<.025 and abs(p['y']-q['y'])<.025 for _,q in shortlist):continue
            shortlist.append((score,p))
            if len(shortlist)>=40:break
        valid=[]
        for score,p in shortlist:
            x0,y0,x1,y1=p['bounds'];patch=gray[y0:y1,x0:x1]
            for variant,alpha,core,lum in logo_templates:
                bg=cv2.resize(patch,(lum.shape[1],lum.shape[0]));composite=bg*(1-alpha)+lum*alpha
                ratios=(np.maximum(bg,composite)[core]+.05)/(np.minimum(bg,composite)[core]+.05)
                contrast=float(np.mean(ratios));weak=float(np.quantile(ratios,.1))
                if contrast<2.2 or weak<1.8:continue
                plan={k:float(p[k]) for k in ('x','y','w','h')}
                plan.update(variant=variant,anchor=family,family=family,contrast=round(contrast,2),personOverlap=0,faceOverlap=0,subjectGap=round(p['gap'],4),negativeSpaceClearance=round(p['room'],4),review=False,approved=True,policy='negative-space-v2',reason='Espace négatif intérieur' if family=='interior' else 'Espace libre proche du sujet',quality=round(score,5))
                valid.append((score+max(0,3-contrast)*.025,plan))
        valid.sort(key=lambda p:p[0]);evaluated[family]=valid
    border=border_candidates(image,analysis,logos,settings,assessment) if comparison else []
    result=[]
    if border:result.append({**border[0],'family':'border','label':'A','familyLabel':'Bordure · repère','policy':'negative-space-v2'})
    def distinct(p,q):
        # At least ~18% of the frame diagonal in normalized center coordinates.
        return np.hypot((p['x']+p['w']/2)-(q['x']+q['w']/2),(p['y']+p['h']/2)-(q['y']+q['h']/2))>=.18
    families=[('interior','B','Espace négatif intérieur'),('near-subject','C','Proche du sujet')] if comparison else [('interior','B','Espace négatif intérieur')]
    for family,label,title in families:
        candidate=next((p for _,p in evaluated.get(family,[]) if all(distinct(p,q) for q in result)),None)
        if candidate:result.append({**candidate,'label':label,'familyLabel':title})
    return result

def place_negative(image,analysis,logos,settings,model_path):
    from aesthetic import assess
    options=negative_candidates(image,analysis,logos,settings,assess(image,analysis,model_path),comparison=False)
    if not options:return {'approved':False,'review':True,'policy':'negative-space-v2','reason':'Aucun espace négatif suffisamment sûr : validation nécessaire','alternatives':[]}
    preferred=next((p for p in options if p['family']=='interior'),next((p for p in options if p['family']=='near-subject'),options[0]))
    return {**preferred,'alternatives':[p for p in options if p is not preferred]}
