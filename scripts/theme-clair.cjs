// Fabrique app/theme-clair.css (mode clair) à partir des feuilles sombres de app/.
//   node scripts/theme-clair.cjs             écrit le fichier
//   node scripts/theme-clair.cjs --verifier  échoue si le fichier n'est plus à jour
// Les feuilles sombres ne sont jamais modifiées. Les corrections à la main vont dans app/theme-clair-retouches.css.
const fs=require('fs'),path=require('path');
const app=path.resolve(__dirname,'../app'),sortie=path.join(app,'theme-clair.css');
// Ordre de chargement : les trois feuilles de main.tsx, puis les autres.
const premieres=['style.css','cinematic.css','experience.css'];
const sources=[...premieres,...fs.readdirSync(app).filter(f=>f.endsWith('.css')&&!premieres.includes(f)&&!f.startsWith('theme-clair')).sort()];
// Zones qui restent sombres dans les deux modes : seulement les cases de logo (les zones photo suivent le mode choisi).
// Les emplacements de logo aussi : un logo blanc doit rester visible sur son fond sombre.
const ZONES=['.logo-slot']; // les zones photo suivent aussi le mode clair ; seules les cases de logo restent sombres (contraste des logos clairs)
// Valeurs claires des variables de la charte (docs/design-system.md).
const VARIABLES={'--bg':'#f3f1ec','--panel':'#fbfaf7','--surface-raised':'#ffffff','--line':'#d9d5cc','--paper':'#17181a','--muted':'#5c5e63'};
// Correspondances exactes de la charte, par rôle.
const EXACT={surface:{'#111214':'#f3f1ec','#191b1e':'#fbfaf7','#24262a':'#ffffff'},ligne:{'#34363b':'#d9d5cc'},texte:{'#f3f1ec':'#17181a','#a5a6aa':'#5c5e63','#c8a77a':'#7a5a2e'}};
const ENCRE=[23,24,26];// texte principal clair, base des voiles

// ---- Couleurs : sRGB <-> OKLCH (clarté perçue L de 0 à 1, saturation C, teinte h) ----
const lin=c=>{c/=255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;};
const gam=c=>Math.round(Math.min(1,Math.max(0,c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055))*255);
function versOklch([r,g,b]){r=lin(r);g=lin(g);b=lin(b);const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);const a=1.9779984951*l-2.428592205*m+.4505937099*s,k=.0259040371*l+.7827717662*m-.808675766*s;return{L:.2104542553*l+.793617785*m-.0040720468*s,C:Math.hypot(a,k),h:Math.atan2(k,a)};}
function depuisOklch(L,C,h){for(;;C*=.94){const a=C*Math.cos(h),k=C*Math.sin(h),l=(L+.3963377774*a+.2158037573*k)**3,m=(L-.1055613458*a-.0638541728*k)**3,s=(L-.0894841775*a-1.291485548*k)**3,rgb=[4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s];if(C<.002||rgb.every(v=>v>-.002&&v<1.002))return rgb.map(gam);}}
const hex2=v=>v.toString(16).padStart(2,'0');
function ecrire({rgb,a}){const h='#'+rgb.map(hex2).join('');return a>=.999?h:h+hex2(Math.round(a*255));}
function lire(t){t=t.toLowerCase();if(t==='white')return{rgb:[255,255,255],a:1};if(t==='black')return{rgb:[0,0,0],a:1};
 if(t[0]==='#'){let h=t.slice(1);if(h.length<5)h=[...h].map(c=>c+c).join('');if(h.length!==6&&h.length!==8)return null;return{rgb:[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)),a:h.length===8?parseInt(h.slice(6),16)/255:1};}
 const n=t.match(/[\d.]+%?/g);if(!n||n.length<3)return null;const v=n.map(x=>x.endsWith('%')?parseFloat(x)/100:parseFloat(x));return{rgb:v.slice(0,3).map((x,i)=>n[i].endsWith('%')?Math.round(x*255):Math.round(x)),a:v.length>3?v[3]:1};}
const CREME=1.6;// teinte chaude des surfaces et des filets (radians)
const neutre=o=>o.C<.03;

// ---- Règles de passage du sombre au clair, selon le rôle de la couleur ----
function clair(c,role){
 const cle=ecrire(c),exact=EXACT[role]&&EXACT[role][cle];if(exact)return lire(exact);
 const o=versOklch(c.rgb);
 if(c.a<.999){// couleurs translucides
  if(o.L<.15)return role==='ombre'?{rgb:c.rgb,a:c.a*.45}:c;// voile noir : gardé ; ombre : adoucie
  if(o.L>.9&&neutre(o))return{rgb:ENCRE,a:Math.min(1,role==='texte'?c.a+.25:role==='ligne'?c.a*.9:c.a*.55)};// voile blanc : devient un voile d'encre
  return{rgb:clair({rgb:c.rgb,a:1},role==='ombre'?'ligne':role).rgb,a:c.a};}
 if(role==='ombre')role=neutre(o)&&o.L<.5?'surface':'ligne';// anneau opaque : suit le fond ou le filet
 if(role==='texte'){
  if(o.L<.4)return c;// texte déjà sombre : il est posé sur un aplat clair
  if(neutre(o))return{rgb:depuisOklch(o.L<.55?.52:Math.min(.5,Math.max(.16,.205+(.955-o.L)*1.17)),Math.min(o.C,.01),o.h),a:1};
  return o.L<.55?c:{rgb:depuisOklch(.47,Math.max(o.C,.07),o.h),a:1};}
 if(role==='surface'){
  if(o.L<.11)return c;// noir profond : fond de photo
  if(neutre(o)){if(o.L>=.5)return c;const L=o.L<=.27?1-.48*(.27-o.L):1-1.1*(o.L-.27);return{rgb:L>.995?[255,255,255]:depuisOklch(L,.007+(.957-Math.min(L,.957))*.05,CREME),a:1};}
  return o.L>=.5?c:{rgb:depuisOklch(.94-(o.L-.25)*.25,Math.min(o.C,.05),o.h),a:1};}
 // filets et contours
 if(neutre(o))return{rgb:o.L<.55?depuisOklch(Math.min(.91,Math.max(.74,.87-.6*(o.L-.33))),.012,CREME):depuisOklch(.25+(.955-Math.min(o.L,.955))*1.06,Math.min(o.C,.01),o.h),a:1};
 return{rgb:o.L>=.6?depuisOklch(o.L-.12,o.C,o.h):depuisOklch(.8,Math.min(o.C,.06),o.h),a:1};}

// ---- Lecture des feuilles (elles sont simples : règles, @media, pas d'imbrication) ----
function decouper(t,sep){const parts=[];let p=0,q='',d=0;for(let i=0;i<t.length;i++){const c=t[i];if(q){if(c==='\\')i++;else if(c===q)q='';}else if(c==='"'||c==="'")q=c;else if(c==='(')p++;else if(c===')')p--;else if(c===sep&&!p){parts.push(t.slice(d,i));d=i+1;}}parts.push(t.slice(d));return parts.map(s=>s.trim()).filter(Boolean);}
function analyser(css){css=css.replace(/\/\*[\s\S]*?\*\//g,'');let i=0;
 const jusqua=fin=>{let p=0,q='',d=i;for(;i<css.length;i++){const c=css[i];if(q){if(c==='\\')i++;else if(c===q)q='';}else if(c==='"'||c==="'")q=c;else if(c==='(')p++;else if(c===')')p--;else if(!p&&fin.includes(c))break;}return css.slice(d,i);};
 const bloc=()=>{const noeuds=[];for(;;){while(/\s/.test(css[i]||''))i++;if(i>=css.length)return noeuds;if(css[i]==='}'){i++;return noeuds;}
   const prelude=jusqua('{;}').trim();if(css[i]!=='{'){i++;continue;}i++;
   if(prelude.startsWith('@')){if(/^@(media|supports|container|layer)\b/.test(prelude))noeuds.push({prelude,enfants:bloc()});else{let n=1;for(;i<css.length&&n;i++){if(css[i]==='{')n++;else if(css[i]==='}')n--;}}}
   else{const corps=jusqua('}');i++;noeuds.push({prelude,decls:decouper(corps,';').map(d=>{const k=d.indexOf(':');return{prop:d.slice(0,k).trim().toLowerCase(),valeur:d.slice(k+1).trim()};})});}}};
 return bloc();}

const COULEUR=/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black)\b|var\(\s*(--[\w-]+)\s*\)/g;
const roleDe=p=>p==='color'||p==='fill'||p==='stroke'||p==='caret-color'||p.startsWith('text-')||p==='-webkit-text-fill-color'?'texte':p.startsWith('background')?'surface':p==='box-shadow'?'ombre':p.startsWith('border')||p.startsWith('outline')||p.startsWith('column-rule')?'ligne':null;
const sombres={};// valeur sombre des variables de couleur définies sur :root (la dernière gagne)
const estRacine=s=>/^(:root|html)$/.test(s.trim());
const feuilles=sources.map(f=>({f,noeuds:analyser(fs.readFileSync(path.join(app,f),'utf8'))}));
// Seules les variables posées hors de tout bloc conditionnel (@media…) comptent.
(function releverVariables(ns){for(const n of ns){if(n.enfants)continue;if(!decouper(n.prelude,',').some(estRacine))continue;for(const d of n.decls)if(d.prop.startsWith('--')&&lire(d.valeur))sombres[d.prop]=d.valeur.toLowerCase();}})(feuilles.flatMap(x=>x.noeuds));
const valeurClaire=v=>VARIABLES[v]||sombres[v];// les accents (doré, succès) gardent leur valeur d'aplat
const premiere=(decls,test)=>{for(const d of decls)if(test(d.prop)){for(const m of d.valeur.matchAll(COULEUR)){const c=lire(m[1]?sombres[m[1]]||'':m[0]);if(c)return c;}}return null;};
// Aplat qui ne change pas : la règle garde alors son texte, et parfois tout le reste.
function natureDuFond(decls){const c=premiere(decls,p=>p==='background'||p==='background-color');if(!c)return'';const o=versOklch(c.rgb);
 if(o.L<.15&&c.a<.999&&c.a>=.3||o.L<.11&&c.a>=.999)return'voile';if(c.a>=.6&&o.L>=.5&&(!neutre(o)||o.L>=.8))return'aplat';return'';}
function convertir(d,fond){
 if(d.prop.startsWith('--')){if(!VARIABLES[d.prop]||!lire(d.valeur))return null;return VARIABLES[d.prop];}
 let role=roleDe(d.prop);if(!role&&d.prop!=='scrollbar-color')return null;if(fond==='voile'||fond==='aplat'&&role==='texte')return null;
 let n=0,change=false;
 const v=d.valeur.replace(COULEUR,(tout,nom)=>{if(d.prop==='scrollbar-color')role=n++?'surface':'ligne';
  if(nom){if(!sombres[nom])return tout;const voulu=ecrire(clair(lire(sombres[nom]),role));if(voulu===valeurClaire(nom))return tout;change=true;return voulu;}
  const c=lire(tout);if(!c)return tout;const voulu=ecrire(clair(c,role));if(voulu!==ecrire(c))change=true;return voulu;});
 return change?v:null;}
// Les règles claires vivent dans @scope : « :scope » désigne <html> et les fait passer devant les règles d'origine.
function selecteur(s){const m=s.match(/^(:root|html)(?![\w-])/);if(m)return':scope'+s.slice(m[0].length);return':scope '+s;}
function rendre(ns){let t='';for(const n of ns){if(n.enfants){const dedans=rendre(n.enfants);if(dedans)t+=n.prelude+'{\n'+dedans+'}\n';continue;}
  const fond=natureDuFond(n.decls),decls=n.decls.map(d=>{const v=convertir(d,fond);return v&&d.prop+':'+v;}).filter(Boolean);
  if(decls.length)t+=decouper(n.prelude,',').map(selecteur).join(',')+'{'+decls.join(';')+'}\n';}return t;}

const zones=ZONES.join(',');
let css='/* Mode clair. Fichier fabriqué par scripts/theme-clair.cjs à partir des feuilles sombres : ne pas le modifier à la main.\n   Corriger dans theme-clair-retouches.css ou dans le script, puis relancer : node scripts/theme-clair.cjs */\n';
css+=':root[data-theme=clair]{color-scheme:light}\n@scope (:root[data-theme=clair]) to ('+zones+'){\n';
for(const{f,noeuds}of feuilles){const t=rendre(noeuds);if(t)css+='/* '+f+' */\n'+t;}
css+='}\n/* Les cases de logo gardent les couleurs sombres de la charte. */\n';
css+=':where(:root[data-theme=clair]) :where('+zones+'){'+Object.keys(VARIABLES).map(v=>v+':'+sombres[v]).join(';')+';color:'+sombres['--paper']+';color-scheme:dark}\n';

if(process.argv.includes('--verifier')){const actuel=fs.existsSync(sortie)?fs.readFileSync(sortie,'utf8').replace(/\r\n/g,'\n'):'';
 if(actuel!==css){console.error('app/theme-clair.css n’est plus à jour : une couleur a changé dans une feuille sombre.\nRelancez : node scripts/theme-clair.cjs, puis vérifiez l’écran concerné en mode clair.');process.exit(1);}
 console.log('app/theme-clair.css est à jour.');}
else{fs.writeFileSync(sortie,css);console.log('app/theme-clair.css écrit : '+css.split('\n').length+' lignes, '+Buffer.byteLength(css)+' octets, '+sources.length+' feuilles lues.');}
