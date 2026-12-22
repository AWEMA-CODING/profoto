import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {SVGLoader} from 'three/examples/jsm/loaders/SVGLoader.js';
import appareilSvg from './intro-appareil.svg?raw';
import {freiner,lancer,lancerFreiner,lineaire,type Piste} from './introChrono';

// Appareil photo 3D de l'animation d'ouverture. Le dessin (app/intro-appareil.svg) est une vue de face : le boîtier
// est sa silhouette épaissie, le dessin est posé sur la face avant, l'objectif est un cylindre qui dépasse.
// Chargé à la demande par app/Intro.tsx, qui joue les pistes d'ici dans sa chronologie. Aucun accès réseau.
export type Scene={pistes:Piste[];rendre:()=>void;liberer:()=>void};
// Repères du dessin, en unités du SVG : taille, centre et rayon de l'objectif, rayon du verre, centre et taille de la fenêtre du flash.
const W=640,H=480,LX=350,LY=288,LR=150,IR=84,FX=350,FY=92,FW=140,FH=36;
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
  poser(new THREE.PlaneGeometry(FW*S,FH*S),lampe,(FX-LX)*S,(LY-FY)*S,AVANT+.008);
  poser(new THREE.PlaneGeometry(1.5,1),mat(0x08090a,.2,.4),(W/2-LX)*S,(LY-H/2-36)*S,AVANT-PROFONDEUR-14*S-.004).rotation.y=Math.PI; // écran au dos, juste derrière le boîtier (biseau compris)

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

  // Mouvements de la scène, en secondes : l'appareil tourne et se pose, la caméra se centre, flash, plongée dans l'objectif.
  // « rendre » redessine la scène : la chronologie l'appelle après chaque mise à jour.
  const tour=freiner(4),pose=freiner(3),centrage=lancerFreiner(3),extinction=freiner(3);
  const pistes:Piste[]=[
   [0,1.5,-Math.PI*2.3,0,tour,v=>{appareil.rotation.y=v;}],[0,1.5,.2,0,tour,v=>{appareil.rotation.x=v;}],[0,1.5,-.06,0,tour,v=>{appareil.rotation.z=v;}],
   [0,1.5,-.4,0,pose,v=>{appareil.position.y=v;}],[0,1.3,.8,1,pose,v=>{appareil.scale.setScalar(v);}],
   [1.2,.5,.5,0,centrage,v=>{camera.position.y=v;}],[1.2,.5,.25,0,centrage,v=>{regard.y=v;}],
   [1.58,.05,0,1,lineaire,v=>{lampe.opacity=v;}],[1.63,.35,1,0,extinction,v=>{lampe.opacity=v;}],
   [1.58,.05,0,90,lineaire,v=>{flash.intensity=v;}],[1.63,.35,90,0,extinction,v=>{flash.intensity=v;}],
   [1.75,.7,10.2,.3,lancer(3),v=>{camera.position.z=v;}],[1.75,.7,30,82,lancer(2),v=>{camera.fov=v;}],
   [2.27,.12,1,0,lineaire,v=>{diaphragme.opacity=v;}],[2.33,.1,1,0,lineaire,v=>{fond.opacity=v;}],
  ];
  return {pistes,rendre,liberer};
 }catch(e){liberer();throw e;} // rien ne reste alloué si la construction échoue en cours de route
}
