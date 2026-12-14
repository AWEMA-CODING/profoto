"""Local YuNet face analysis, one JSON request/response. No network."""
import sys,json,base64,os
from pathlib import Path
import cv2,numpy as np
cv2.setNumThreads(2)
def run():
    request=json.load(sys.stdin); model=Path(os.environ.get('SIGNE_ROOT',str(Path(__file__).resolve().parent.parent)))/'engine'/'models'/'face_detection_yunet_2023mar.onnx'
    if not model.exists(): raise RuntimeError('Modèle de visages local absent')
    detector=cv2.FaceDetectorYN.create(str(model),'',(320,320),score_threshold=.65,nms_threshold=.3,top_k=500)
    result=[]
    for photo in request:
        data=base64.b64decode(photo['thumbnail'].split(',',1)[1]); image=cv2.imdecode(np.frombuffer(data,np.uint8),cv2.IMREAD_COLOR)
        if image is None: raise RuntimeError('Image illisible')
        h,w=image.shape[:2]; detector.setInputSize((w,h)); _,found=detector.detect(image)
        faces=[]
        if found is not None:
            for f in found:
                x,y,fw,fh=map(float,f[:4]);x0=max(0,(x-fw*.25)/w);y0=max(0,(y-fh*.35)/h)
                x1=min(1,(x+fw*1.25)/w);y1=min(1,(y+fh*1.6)/h)
                faces.append([x0,y0,x1-x0,y1-y0])
        result.append({'id':photo['id'],'faces':faces})
    return result
try: print(json.dumps({'photos':run()}))
except Exception as e: print(json.dumps({'error':str(e)}));sys.exit(1)
