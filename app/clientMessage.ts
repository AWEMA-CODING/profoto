// Builds the ready-to-send client message (WhatsApp or e-mail) for a gallery link.
export type MessageKind='selection'|'resend'|'delivery';
export type MessageInput={kind:MessageKind;client:string;title:string;url:string;code:string;limit:number;selected:number;expires:number;signature:string;extras?:boolean;retouch?:number;raw?:number};

export function messageKind(delivery:boolean,selected:number):MessageKind{return delivery?'delivery':selected>0?'resend':'selection';}

const money=(n:number)=>Math.round(n||0).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g,' ')+' F';

export function clientMessage(m:MessageInput,channel:'whatsapp'|'email'){
 const b=(s:string)=>channel==='whatsapp'?'*'+s+'*':s;
 const until=new Date(m.expires).toLocaleDateString('fr-FR',{day:'numeric',month:'long'});
 const code=m.code||'[CODE]';
 const hello='Bonjour '+(m.client.trim()||'')+' 👋';
 const lines:string[]=[hello,''];
 if(m.kind==='delivery'){
  lines.push('Vos photos retouchées (« '+m.title+' ») sont prêtes ! 🎉','','👉 Lien de téléchargement : '+m.url,'🔐 '+b('Code d’accès')+' : '+code,'','Vous pouvez les télécharger une par une ou toutes ensemble en ZIP.','Pensez à les enregistrer avant le '+until+'.');
 }else{
  if(m.kind==='resend')lines.push('Voici votre '+b('nouveau lien')+' pour continuer votre sélection. 📸','',b('Vos '+m.selected+' photo'+(m.selected>1?'s':'')+' déjà choisie'+(m.selected>1?'s sont conservées':' est conservée'))+', vous les retrouverez cochées. '+(m.extras?'Votre forfait comprend '+b(m.limit+' photos')+'.':'Vous pouvez choisir jusqu’à '+b(m.limit+' photos')+'.'));
  else lines.push('Vos photos (« '+m.title+' ») sont prêtes ! 📸','',(m.extras?'Votre forfait comprend '+b(m.limit+' photos')+'.':'Vous pouvez choisir '+b('jusqu’à '+m.limit+' photos')+'.'));
  if(m.extras)lines.push('Au-delà de '+m.limit+' photos, chaque photo en plus coûte '+b(money(m.retouch||0))+' retouchée ou '+b(money(m.raw||0))+' brute (sans retouche). Le total s’affiche en direct dans la galerie.');
  lines.push('','👉 '+(m.kind==='resend'?'Nouveau lien':'Lien')+' : '+m.url,'🔐 '+b('Code d’accès')+' : '+code,'');
  if(m.kind==='resend')lines.push('L’ancien lien ne fonctionne plus, merci d’utiliser celui-ci.');
  else lines.push(b('Comment faire :'),'1️⃣ Ouvrez le lien sur votre téléphone ou votre ordinateur','2️⃣ Entrez le code d’accès','3️⃣ Touchez les photos qui vous plaisent'+(m.extras?' et indiquez « Retouchée » ou « Brute »':''),'4️⃣ Quand votre choix est fait, appuyez sur '+b('Confirmer'),'','Vous pouvez changer d’avis tant que vous n’avez pas confirmé. Les photos de la galerie sont des aperçus marqués ; vous recevrez les photos retouchées en haute qualité après votre choix.');
  lines.push('Merci de faire votre sélection avant le '+until+'.');
 }
 lines.push('','Je reste disponible pour toute question 🙏');
 if(m.signature.trim())lines.push('',m.signature.trim());
 return lines.join('\n');
}

export function messageSubject(m:MessageInput){return m.kind==='delivery'?'Vos photos retouchées sont prêtes — '+m.title:m.kind==='resend'?'Nouveau lien pour votre sélection — '+m.title:'Choisissez vos photos — '+m.title;}
