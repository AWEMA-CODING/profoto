"use strict";
const patterns={single:[[1,1]],pair:[[.5,1],[.5,1]],stack:[[1,.5],[1,.5]],grid:[[.5,.5],[.5,.5],[.5,.5],[.5,.5]],triptych:[[1/3,1],[1/3,1],[1/3,1]],feature3:[[2/3,1],[1/3,.5],[1/3,.5]],featureRight:[[2/3,1],[1/3,.5],[1/3,.5]],banner3:[[1,.6],[.5,.4],[.5,.4]],bannerBottom:[[1,.6],[.5,.4],[.5,.4]]};
function safeCrop(photo,target){
 const original=photo.edits||{},rotation=original.rotation||0;
 const fallback={...original,fit:'contain',zoom:1,x:50,y:50};
 // Rotating an element after object-fit changes its true bounds; never crop it automatically.
 if(rotation||!Array.isArray(photo.faces))return {...fallback,cropReason:rotation?'Rotation : image entière conservée':'Analyse indisponible : image entière conservée'};
 if(!photo.faces.length)return {...original,fit:'cover',zoom:1,x:50,y:50,cropReason:'Aucun visage détecté : remplissage centré, à vérifier'};
 const ratio=photo.width/photo.height;
 const vw=Math.min(1,target/ratio),vh=Math.min(1,ratio/target);
 const x0=Math.min(...photo.faces.map(f=>f[0])),x1=Math.max(...photo.faces.map(f=>f[0]+f[2]));
 const y0=Math.min(...photo.faces.map(f=>f[1])),y1=Math.max(...photo.faces.map(f=>f[1]+f[3]));
 if(x1-x0>vw+1e-8||y1-y0>vh+1e-8)return {...fallback,cropReason:'Groupe trop étendu : image entière conservée'};
 function position(lo,hi,visible){if(visible>=.999999)return 50;const min=Math.max(0,hi-visible),max=Math.min(lo,1-visible),origin=Math.max(min,Math.min(max,(lo+hi-visible)/2));return origin/(1-visible)*100;}
 return {...original,fit:'cover',zoom:1,rotation:0,x:position(x0,x1,vw),y:position(y0,y1,vh),cropReason:'Visages détectés préservés'};
}
function pageRatio(book,layout,index){const dims=book.format==='A3'?[297,420]:[210,297];if(book.orientation==='landscape')dims.reverse();const themed=book.theme&&book.theme!=='classic',w=dims[0]-(themed?32:24),h=dims[1]-(themed?40:32);const slot=patterns[layout]?.[index]||[1,1];const cols=layout==='triptych'?3:['pair','grid','feature3','featureRight','banner3','bannerBottom'].includes(layout)?2:1;const rows=['stack','grid','feature3','featureRight','banner3','bannerBottom'].includes(layout)?2:1;return ((w-5*(cols-1))*slot[0]+(slot[0]===1?5*(cols-1):0))/((h-5*(rows-1))*slot[1]+(slot[1]===1?5*(rows-1):0));}
module.exports={safeCrop,pageRatio,patterns};
