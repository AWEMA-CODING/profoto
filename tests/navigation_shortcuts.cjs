// Contrat des raccourcis d'écran (ticket 9), sans lancer l'application :
// l'ordre du rail, les gardes clavier et la liste de l'aide F1.
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const navigation=fs.readFileSync(path.join(__dirname,'../app/Navigation.tsx'),'utf8');
const guide=fs.readFileSync(path.join(__dirname,'../app/UserGuide.tsx'),'utf8');
// Les 6 écrans principaux, dans l'ordre affiché dans « ESPACE DE TRAVAIL ».
const labels=['Livres photo','Accueil','Galeries clients','Sélections clients','Livraisons','Profoto Online'];
let at=-1;
for(const label of labels){const next=navigation.indexOf("label:'"+label+"'");assert(next>at,'ordre du rail : '+label);at=next;}
assert(navigation.includes('items.slice(0,6)'),'Ctrl+1 à Ctrl+6 couvrent les 6 écrans principaux');
assert(navigation.includes("shortcut:'Ctrl+'"),'le raccourci affiché est Ctrl+chiffre');
// Touche physique (AZERTY : le chiffre demande Maj) et pavé numérique.
assert(navigation.includes('(?:Digit|Numpad)([1-6])'),'touches Digit1 à Digit6 et Numpad1 à Numpad6');
// Pas de changement d'écran en pleine saisie ni fenêtre ouverte.
assert(navigation.includes("closest('input,textarea,select,[contenteditable]')"),'garde champs de saisie');
assert(navigation.includes('[aria-modal="true"],dialog[open]'),'garde fenêtre ouverte');
// L'aide F1 lit la même liste que la navigation : pas de copie à tenir à jour.
assert(guide.includes("import {screenShortcuts} from './Navigation'"),'aide F1 branchée sur la navigation');
assert(guide.includes("'Raccourcis clavier'"),'chapitre des raccourcis dans l’aide F1');
console.log('PASS raccourcis Ctrl+1 à Ctrl+6 : ordre du rail, gardes saisie/fenêtre, liste dans l’aide F1');
