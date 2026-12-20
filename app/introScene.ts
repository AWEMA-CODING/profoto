import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {SVGLoader} from 'three/examples/jsm/loaders/SVGLoader.js';
import gsap from 'gsap';
import appareilSvg from './intro-appareil.svg?raw';

// Appareil photo 3D de l'animation d'ouverture. Le dessin (app/intro-appareil.svg) est une vue de face : le boîtier
// est sa silhouette épaissie, le dessin est posé sur la face avant, l'objectif est un cylindre qui dépasse.
// Chargé à la demande par app/Intro.tsx, qui fournit la chronologie et reçoit GSAP d'ici. Aucun accès réseau.
export {gsap};
export type Scene={ajouter:(tl:gsap.core.Timeline)=>void;liberer:()=>void};
// Repères du dessin, en unités du SVG : taille, centre et rayon de l'objectif, rayon du diaphragme, tête du flash.
const W=617.15,H=471.26,LX=374.5,LY=282,LR=170,IR=84,FX=372,FY=74;
// Centre de l'objectif en pourcentage de l'image : la version à plat tourne et zoome autour de ce point.
export const CENTRE={x:LX/W*100,y:LY/H*100};
// Adresse d'image du dessin (blob:, autorisée par la CSP). À révoquer par l'appelant avec URL.revokeObjectURL.
export const urlAppareil=()=>URL.createObjectURL(new Blob([appareilSvg],{type:'image/svg+xml'}));
const S=3.6/W,OR=0xc8a77a,PROFONDEUR=1,AVANT=.5,FUT=.62,R=LR*S,RI=IR*S;

async function tramer(){
 const url=urlAppareil(),img=new Image();
 try{img.src=url;await img.decode();const c=document.createElement('canvas');c.width=2048;c.height=Math.round(2048*H/W);c.getContext('2d')!.drawImage(img,0,0,c.width,c.height);return c;}
 finally{URL.revokeObjectURL(url);}
}
export async function creerScene3d(toile:HTMLCanvasElement):Promise<Scene>{
 const image=await tramer();
 const renderer=new THREE.WebGLRenderer({canvas:toile,antialias:true,alpha:true});
 const scene=new THREE.Scene(),textures:THREE.Texture[]=[];let observateur:ResizeObserver|null=null,reflets:THREE.WebGLRenderTarget|null=null;
 const liberer=()=>{
  observateur?.disconnect();reflets?.dispose();
  scene.traverse(o=>{const m=o as THREE.Mesh;if(!m.isMesh)return;m.geometry.dispose();(Array.isArray(m.material)?m.material:[m.material]).forEach(x=>x.dispose());});
  textures.forEach(t=>t.dispose());renderer.dispose();renderer.forceContextLoss();
 };
 try{
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
  const pmrem=new THREE.PMREMGenerator(renderer),salle=new RoomEnvironment();
  reflets=pmrem.fromScene(salle,.04);salle.dispose();pmrem.dispose();
  scene.environment=reflets.texture;scene.environmentIntensity=.5;
  const camera=new THREE.PerspectiveCamera(30,1.6,.05,60),regard={y:.25};

  // Une texture pour l'image entière, puis deux recadrages ronds (bague d'objectif, diaphragme) qui partagent la même image.
  const entiere=new THREE.CanvasTexture(image);entiere.colorSpace=THREE.SRGBColorSpace;entiere.anisotropy=8;textures.push(entiere);
  const recadrer=(rayon:number)=>{const t=entiere.clone();t.repeat.set(2*rayon/W,2*rayon/H);t.offset.set((LX-rayon)/W,1-(LY+rayon)/H);t.needsUpdate=true;textures.push(t);return t;};
  const mat=(color:number,roughness:number,metalness:number)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
  const coque=mat(0x161719,.55,.5),fut=mat(0x141516,.45,.65),stries=mat(0x0c0d0e,.85,.2),or=mat(OR,.28,.9);
  const peau=new THREE.MeshStandardMaterial({map:entiere,alphaTest:.5,roughness:.8,metalness:0,envMapIntensity:.12,color:0xb4b4b4});
  const bague=new THREE.MeshStandardMaterial({map:recadrer(LR),roughness:1,metalness:0,envMapIntensity:0,color:0xb4b4b4});
  const diaphragme=new THREE.MeshStandardMaterial({map:recadrer(IR),roughness:1,metalness:0,envMapIntensity:0,color:0xb4b4b4,transparent:true});
  const fond=new THREE.MeshBasicMaterial({color:0x020304,transparent:true});
  const lampe=new THREE.MeshBasicMaterial({color:0xfff6e6,transparent:true,opacity:0});

  const appareil=new THREE.Group();scene.add(appareil);
  const poser=(geometry:THREE.BufferGeometry,material:THREE.Material,x=0,y=0,z=0)=>{const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);appareil.add(m);return m;};
  const coucher=(m:THREE.Mesh)=>{m.rotation.x=Math.PI/2;return m;}; // cylindre couché dans l'axe de l'objectif

  // Boîtier : le premier tracé du dessin est sa silhouette. L'objectif est sur l'axe de rotation.
  const silhouette=SVGLoader.createShapes(new SVGLoader().parse(appareilSvg).paths[0]);
  const boitier=new THREE.Mesh(new THREE.ExtrudeGeometry(silhouette,{depth:PROFONDEUR/S,bevelEnabled:true,bevelThickness:7,bevelSize:5,bevelOffset:-5,bevelSegments:3,curveSegments:14}),coque);
  boitier.scale.set(S,-S,S);boitier.position.set(-LX*S,LY*S,AVANT-PROFONDEUR-7*S);appareil.add(boitier);
  poser(new THREE.PlaneGeometry(W*S,H*S),peau,(W/2-LX)*S,(LY-H/2)*S,AVANT+.004);
  poser(new THREE.PlaneGeometry(200*S,46*S),lampe,(FX-LX)*S,(LY-FY)*S,AVANT+.008);
  poser(new THREE.PlaneGeometry(1.5,1),mat(0x08090a,.2,.4),-.35,-.1,AVANT-PROFONDEUR-14*S-.004).rotation.y=Math.PI; // écran au dos, juste derrière le boîtier (biseau compris)

  // Objectif : fût, bague dorée, dessin sur la face avant, puis un tunnel d'anneaux qui défilent pendant la plongée.
  coucher(poser(new THREE.CylinderGeometry(R,R*1.02,FUT*.45,72,1,true),fut,0,0,AVANT+FUT*.225));
  coucher(poser(new THREE.CylinderGeometry(R*.96,R*.96,FUT*.35,72,1,true),stries,0,0,AVANT+FUT*.62));
  coucher(poser(new THREE.CylinderGeometry(R,R*.97,FUT*.22,72,1,true),fut,0,0,AVANT+FUT*.89));
  poser(new THREE.TorusGeometry(R*.985,.02,16,120),or,0,0,AVANT+FUT*.46);
  poser(new THREE.RingGeometry(RI,R,120),bague,0,0,AVANT+FUT);
  poser(new THREE.CircleGeometry(RI,96),diaphragme,0,0,AVANT+FUT-.002);
  const paroi=new THREE.MeshStandardMaterial({color:0x0b0c0e,roughness:.7,metalness:.4,side:THREE.BackSide});
  for(let i=0;i<7;i++){const r=RI*(.96-i*.075),z=AVANT+FUT-.14-i*.2;poser(new THREE.TorusGeometry(r,.01+i*.002,12,96),i%2?fut:or,0,0,z);coucher(poser(new THREE.CylinderGeometry(r+.05,r+.012,.2,64,1,true),paroi,0,0,z-.1));} // le tunnel reste à l'intérieur du boîtier
  poser(new THREE.CircleGeometry(RI*.5,64),fond,0,0,AVANT+FUT-1.6);

  scene.add(new THREE.AmbientLight(0xffffff,.5));
  const principale=new THREE.DirectionalLight(0xfff4e6,1.7);principale.position.set(3.5,4.5,6);scene.add(principale);
  const contre=new THREE.DirectionalLight(OR,3.4);contre.position.set(-5,2.5,-4);scene.add(contre);
  const appoint=new THREE.DirectionalLight(0x9fb4d8,.6);appoint.position.set(-4,-1,5);scene.add(appoint);
  const flash=new THREE.PointLight(0xfff2dc,0,30,1.6);flash.position.set((FX-LX)*S,(LY-FY)*S,AVANT+1.2);appareil.add(flash);

  const rendre=()=>{camera.lookAt(0,regard.y,0);camera.updateProjectionMatrix();renderer.render(scene,camera);};
  const cadre=toile.parentElement!;
  const ajuster=()=>{const w=cadre.clientWidth,h=cadre.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;rendre();};
  observateur=new ResizeObserver(ajuster);observateur.observe(cadre);
  camera.position.set(0,.5,10.2);ajuster();

  const ajouter=(tl:gsap.core.Timeline)=>{
   tl.eventCallback('onUpdate',rendre); // la scène occupe l'unique « onUpdate » de la chronologie : Intro.tsx ne doit pas en poser
   tl.fromTo(appareil.rotation,{y:-Math.PI*2.3,x:.2,z:-.06},{y:0,x:0,z:0,duration:1.5,ease:'power3.out'},0)
     .fromTo(appareil.position,{y:-.4},{y:0,duration:1.5,ease:'power2.out'},0)
     .fromTo(appareil.scale,{x:.8,y:.8,z:.8},{x:1,y:1,z:1,duration:1.3,ease:'power2.out'},0)
     .to(camera.position,{y:0,duration:.5,ease:'power2.inOut'},1.2)
     .fromTo(regard,{y:.25},{y:0,duration:.5,ease:'power2.inOut'},1.2)
     .fromTo(lampe,{opacity:0},{opacity:1,duration:.05,ease:'none'},1.58)
     .to(lampe,{opacity:0,duration:.35,ease:'power2.out'},1.63)
     .fromTo(flash,{intensity:0},{intensity:90,duration:.05,ease:'none'},1.58)
     .to(flash,{intensity:0,duration:.35,ease:'power2.out'},1.63)
     .to(camera.position,{z:.3,duration:.7,ease:'power2.in'},1.75)
     .fromTo(camera,{fov:30},{fov:82,duration:.7,ease:'power1.in'},1.75)
     .fromTo(diaphragme,{opacity:1},{opacity:0,duration:.12,ease:'none'},2.27)
     .fromTo(fond,{opacity:1},{opacity:0,duration:.1,ease:'none'},2.33);
   rendre();
  };
  return {ajouter,liberer};
 }catch(e){liberer();throw e;} // rien ne reste alloué si la construction échoue en cours de route
}
