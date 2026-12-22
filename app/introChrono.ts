// Chronologie de l'animation d'ouverture, sans bibliothèque (voir app/Intro.tsx et app/introScene.ts).
// Une piste fait passer une valeur de « de » à « a », à partir de « debut » et pendant « duree » secondes ;
// « poser » applique la valeur. Une durée nulle sert à basculer une valeur d'un coup.
export type Courbe=(p:number)=>number;
export type Piste=[debut:number,duree:number,de:number,a:number,courbe:Courbe,poser:(v:number)=>void];
export type Chrono={finir:()=>void;arreter:()=>void};
// Courbes d'allure. n règle la force de l'effet : 2 (léger), 3, 4 (marqué).
export const lineaire:Courbe=p=>p;
export const lancer=(n:number):Courbe=>p=>p**n; // départ lent
export const freiner=(n:number):Courbe=>p=>1-(1-p)**n; // arrivée lente
export const lancerFreiner=(n:number):Courbe=>p=>p<.5?(2*p)**n/2:1-(2-2*p)**n/2;

// Joue les pistes pendant « duree » secondes, appelle « chaqueImage » après chaque mise à jour, puis « fin » une seule fois.
export function chronologie(duree:number,pistes:Piste[],chaqueImage:()=>void,fin:()=>void):Chrono{
 const ordre=[...pistes].sort((a,b)=>a[0]-b[0]);
 // Chaque piste commencée pose sa valeur ; quand plusieurs pistes règlent la même valeur, la plus récente l'emporte.
 const afficher=(t:number)=>{for(const [debut,d,de,a,courbe,poser] of ordre)if(t>=debut)poser(de+(a-de)*courbe(d?Math.min(1,(t-debut)/d):1));chaqueImage();};
 let t=0,avant=0,image=0,fini=false;
 const finir=()=>{if(fini)return;fini=true;cancelAnimationFrame(image);afficher(duree);fin();};
 const avancer=(maintenant:number)=>{
  const ecart=avant?(maintenant-avant)/1000:0;avant=maintenant;
  t+=ecart>.5?.033:ecart; // après un blocage (fenêtre masquée, machine occupée), l'animation reprend où elle en était au lieu de sauter
  if(t>=duree){finir();return;}
  afficher(t);image=requestAnimationFrame(avancer);
 };
 // État de départ : chaque valeur prend le « de » de sa première piste, puis l'image du temps zéro est affichée.
 for(let i=ordre.length;i--;)ordre[i][5](ordre[i][2]);
 afficher(0);image=requestAnimationFrame(avancer);
 return {finir,arreter:()=>{fini=true;cancelAnimationFrame(image);}};
}
