import React,{useEffect,useRef,useState} from 'react';
import type gsap from 'gsap'; // type seulement : GSAP arrive avec ./introScene, à la demande
import './intro.css';

// Animation d'ouverture (3 s) : l'appareil tourne, flash, plongée dans l'objectif, arrivée dans l'application.
// Toujours passable (clic, Échap), désactivable (« Ne plus afficher », recherche rapide), absente si le système
// demande de réduire les animations ou si un outil de test pilote la fenêtre. Voir docs/design-system.md.
const REGLAGE='profoto.intro',JOUEE='profoto.intro.jouee';
export const introActive=()=>localStorage.getItem(REGLAGE)!=='off';
export const reglerIntro=(active:boolean)=>{if(active)localStorage.removeItem(REGLAGE);else localStorage.setItem(REGLAGE,'off');};
function doitJouer(){
 const reglage=localStorage.getItem(REGLAGE);
 if(reglage==='off'||sessionStorage.getItem(JOUEE)||matchMedia('(prefers-reduced-motion: reduce)').matches)return false; // « réduire les animations » l'emporte toujours
 if(reglage==='force')return true; // tests et démonstrations : joue même sous un outil de test
 return !navigator.webdriver;
}
type Gsap=typeof gsap;type Chrono=gsap.core.Timeline;type Ajout=(tl:Chrono)=>void;
// Version à plat : la même image, sans 3D. Utilisée si la scène 3D ne peut pas démarrer.
const ajouterPlat=(g:Gsap,image:HTMLImageElement,centre:{x:number;y:number}):Ajout=>tl=>{
 g.set(image,{xPercent:-centre.x,yPercent:-centre.y,transformOrigin:centre.x+'% '+centre.y+'%'});
 tl.fromTo(image,{rotationY:-540,rotationX:14,scale:.78},{rotationY:0,rotationX:0,scale:1,duration:1.5,ease:'power3.out'},0)
   .to(image,{scale:46,duration:.7,ease:'power2.in'},1.75);
};
export function Intro(){
 // mode : « attente » pendant le chargement, puis « 3d », ou « plat » si la 3D échoue.
 const [visible,setVisible]=useState(doitJouer),[mode,setMode]=useState<'attente'|'3d'|'plat'>('attente');
 const couche=useRef<HTMLDivElement>(null),voile=useRef<HTMLDivElement>(null),toile=useRef<HTMLCanvasElement>(null),dessin=useRef<HTMLImageElement>(null),marque=useRef<HTMLDivElement>(null),eclair=useRef<HTMLDivElement>(null),actions=useRef<HTMLDivElement>(null),chrono=useRef<Chrono|null>(null);
 const passer=()=>{if(chrono.current)chrono.current.progress(1);else setVisible(false);};
 useEffect(()=>{
  if(!visible)return;
  sessionStorage.setItem(JOUEE,'1');
  let vivant=true,liberer=()=>{};
  const avant=document.activeElement as HTMLElement|null;couche.current?.focus(); // le clavier va à la couche, pas à l'application cachée dessous ; il retrouve sa place à la fin
  import('./introScene').then(async({gsap:g,creerScene3d,urlAppareil,CENTRE})=>{
   if(!vivant)return;
   let ajouter:Ajout;
   try{const scene=await creerScene3d(toile.current!);if(!vivant){scene.liberer();return;}liberer=scene.liberer;ajouter=scene.ajouter;setMode('3d');}
   catch(e){
    if(!vivant)return;
    console.warn('Intro : scène 3D indisponible, version à plat.',e);
    const url=urlAppareil();liberer=()=>URL.revokeObjectURL(url);dessin.current!.src=url;
    ajouter=ajouterPlat(g,dessin.current!,CENTRE);setMode('plat');
   }
   const rayon=Math.hypot(innerWidth,innerHeight)/2*1.04;
   const tl=g.timeline({onComplete:()=>{if(vivant)setVisible(false);}});
   tl.fromTo(marque.current,{opacity:0,y:14},{opacity:1,y:0,duration:.6,ease:'power2.out'},.25)
     .to(marque.current,{opacity:0,duration:.22,ease:'power1.in'},1.46)
     .fromTo(eclair.current,{opacity:0},{opacity:1,duration:.06,ease:'none'},1.6)
     .to(eclair.current,{opacity:0,duration:.42,ease:'power2.out'},1.66)
     .to(actions.current,{opacity:0,duration:.15,ease:'none'},2.2)
     .set(voile.current,{visibility:'visible'},2.38)
     .fromTo(voile.current,{'--flou':'10px'},{'--flou':'0px',duration:.58,ease:'power2.out',immediateRender:false},2.4)
     .fromTo(couche.current,{'--trou':'0px'},{'--trou':rayon+'px',duration:.55,ease:'power2.out'},2.42)
     .set({},{},3);
   ajouter(tl);chrono.current=tl;
  }).catch(e=>{console.warn('Intro : animation abandonnée.',e);if(vivant)setVisible(false);}); // module introuvable ou erreur imprévue : on ouvre l'application sans animation
  // Pendant l'animation, aucune touche n'atteint l'application : Échap passe, Tab alterne entre la couche et « Ne plus afficher ».
  const touche=(e:KeyboardEvent)=>{e.stopPropagation();if(e.key==='Tab'){e.preventDefault();const bouton=couche.current?.querySelector('button');(document.activeElement===bouton?couche.current:bouton)?.focus();}else if(e.key==='Escape'){e.preventDefault();passer();}};
  window.addEventListener('keydown',touche,true);
  return()=>{vivant=false;window.removeEventListener('keydown',touche,true);chrono.current?.kill();chrono.current=null;liberer();avant?.focus?.();};
 },[visible]);
 if(!visible)return null;
 return <>
  <div className="intro-voile" ref={voile}/>
  <div className="intro" ref={couche} tabIndex={-1} data-mode={mode} role="dialog" aria-modal="true" aria-label="Animation d’ouverture" onClick={passer}>
   <canvas ref={toile}/>
   <div className="intro-plat"><img ref={dessin} alt=""/></div>
   <div className="intro-marque" ref={marque}><b>Profoto</b><small>LE STUDIO PHOTO</small></div>
   <div className="intro-eclair" ref={eclair}/>
   <div className="intro-actions" ref={actions}><span>Cliquer ou Échap pour passer</span><button onClick={e=>{e.stopPropagation();reglerIntro(false);passer();}}>Ne plus afficher</button></div>
  </div>
 </>;
}
