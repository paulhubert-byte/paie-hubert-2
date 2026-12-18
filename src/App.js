import React, { useState, useEffect, useRef } from "react";
import "./print.css";

// ─── Firebase ─────────────────────────────────────────────────────────────────
import { initializeApp } from "firebase/app";
import { getFirestore, doc, setDoc, getDoc } from "firebase/firestore";
const firebaseConfig = {
  apiKey: "AIzaSyAk2U6Yw0kD-RiZqllrmKCuVTH5IZagN3s",
  authDomain: "paie-hubert.firebaseapp.com",
  projectId: "paie-hubert",
  storageBucket: "paie-hubert.firebasestorage.app",
  messagingSenderId: "227675242980",
  appId: "1:227675242980:web:311063ecd097c13c5cc7f1"
};
let db = null;
try { const app = initializeApp(firebaseConfig); db = getFirestore(app); } catch(e) {}
async function fbSave(data) { if(!db) return; try { await setDoc(doc(db,"paie","v2"),data); } catch(e){} }
async function fbLoad() {
  if(!db) return null;
  try {
    // Essayer d'abord la nouvelle clé v2
    let s=await getDoc(doc(db,"paie","v2"));
    if(s.exists()) return s.data();
    // Sinon essayer l'ancienne clé "donnees"
    s=await getDoc(doc(db,"paie","donnees"));
    if(s.exists()) return s.data();
    return null;
  } catch(e){ return null; }
}

// ─── Constantes ───────────────────────────────────────────────────────────────
const SK = "hubert_paie_v6";
const MOIS = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
const MOTIFS = ["CP","Maladie","CFA","Accident du travail","Jour férié","Absence autorisée","Absence injustifiée","Formation","Autre"];
const H_NORM = 7.83;   // heures normales L-J
const H_VEN  = 3.68;   // heures vendredi
const H_MOIS = 151.67; // base mensuelle annualisée
const H_SEM  = 35;     // base hebdo
const H_HS50 = 43;     // seuil HS50%
const JOURS  = ["Lundi","Mardi","Mercredi","Jeudi","Vendredi"];
const ZONES  = [1,2,3,4,5,6,7,8,9,10];
// Limites des zones (km à vol d'oiseau depuis le dépôt) : zone 1 < 10 km, zone 2 < 20 km… zone 10 au-delà de 110 km
const ZONE_MAX_KM = [10,20,30,40,50,60,70,90,110];
function zoneFromKm(km){ for(let i=0;i<ZONE_MAX_KM.length;i++){ if(km<ZONE_MAX_KM[i]) return i+1; } return 10; }
function zoneLabel(z){ const min=z===1?0:ZONE_MAX_KM[z-2]; const max=ZONE_MAX_KM[z-1]; return max?`${min} à ${max} km`:`plus de ${min} km`; }
// Dépôt : 1 allée de la Batellerie, 76920 Amfreville-la-Mi-Voie (position réglable sur la carte)
const DEPOT_ADRESSE = "1 Allée de la Batellerie, 76920 Amfreville-la-Mi-Voie";
const DEPOT_DEFAUT  = { lat:49.4028, lng:1.1311 }; // centre d'Amfreville-la-Mi-Voie, en attendant le réglage précis
function distKm(a, b){
  const R=6371, dLat=(b.lat-a.lat)*Math.PI/180, dLng=(b.lng-a.lng)*Math.PI/180;
  const x=Math.sin(dLat/2)**2+Math.cos(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*Math.sin(dLng/2)**2;
  return R*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
}
// Nombre saisi avec virgule ou point
function num(v){ const n=parseFloat(String(v??"").replace(",",".")); return isNaN(n)?0:n; }
// Panier du jour : automatique (> 4 h travaillées, hors CFA) sauf forçage manuel
function panierAuto(j){ const h=num(j.heures); return !j.horsContrat && h>4 && j.chantier!=="CFA"; }
function panierJour(j){ if(j.panierForce==="oui") return true; if(j.panierForce==="non") return false; return panierAuto(j); }

// ─── Salariés de base ─────────────────────────────────────────────────────────
const SALARIES_DEFAUT = [
  { id:1, nom:"CHEIKH Djamel",      contrat:"CDI",      coef:250,      tauxH:15.507, abattement:true,  hMensuel:151.67 },
  { id:2, nom:"COULIBALY Sekou",    contrat:"Apprenti", coef:"Apprent",tauxH:8.316,  abattement:false, hMensuel:151.67 },
  { id:3, nom:"EL YAHYAOUI Mourad", contrat:"CDI",      coef:250,      tauxH:15.507, abattement:true,  hMensuel:151.67 },
  { id:4, nom:"LANNEE Xavier",      contrat:"CDI",      coef:270,      tauxH:16.464, abattement:true,  hMensuel:151.67 },
  { id:5, nom:"MOREAU Dominique",   contrat:"CDI",      coef:250,      tauxH:15.507, abattement:true,  hMensuel:151.67 },
  { id:6, nom:"VINCENT Dominique",  contrat:"CDI",      coef:270,      tauxH:16.464, abattement:true,  hMensuel:151.67 },
  { id:7, nom:"HUBERT Paul",        contrat:"CDI",      coef:"Cadre",  tauxH:null,   abattement:false, hMensuel:151.67 },
];

// ─── Utilitaires ──────────────────────────────────────────────────────────────
function isoWeekToMonday(year, week) {
  const jan4 = new Date(year,0,4);
  const dow = jan4.getDay()||7;
  const mon = new Date(jan4);
  mon.setDate(jan4.getDate()-(dow-1)+(week-1)*7);
  return mon;
}
function addDays(d,n){ return new Date(d.getTime()+n*86400000); }
function fmtDate(d){ return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function fmtJour(d){ const j=["Dim","Lun","Mar","Mer","Jeu","Ven","Sam"]; return `${j[d.getDay()]} ${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}`; }
function fmtDateFR(ds){ if(!ds)return""; const d=new Date(ds); return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`; }
function getISOWeek(d){ const t=new Date(d); t.setHours(0,0,0,0); t.setDate(t.getDate()+4-(t.getDay()||7)); const j=new Date(t.getFullYear(),0,1); return Math.ceil((((t-j)/86400000)+1)/7); }

function paques(y) {
  const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3);
  const h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);
  return new Date(y,Math.floor((h+l-7*m+114)/31)-1,((h+l-7*m+114)%31)+1);
}
function getFeries(y) {
  const p=paques(y), add=(d,n)=>new Date(d.getTime()+n*86400000);
  const fmt=d=>fmtDate(d);
  return {
    [fmt(new Date(y,0,1))]:"1er janvier",
    [fmt(add(p,1))]:"Lundi de Pâques",
    [fmt(new Date(y,4,1))]:"Fête du Travail",
    [fmt(new Date(y,4,8))]:"Victoire 1945",
    [fmt(add(p,39))]:"Ascension",
    [fmt(add(p,50))]:"Lundi de Pentecôte",
    [fmt(new Date(y,6,14))]:"Fête Nationale",
    [fmt(new Date(y,7,15))]:"Assomption",
    [fmt(new Date(y,10,1))]:"Toussaint",
    [fmt(new Date(y,10,11))]:"Armistice",
    [fmt(new Date(y,11,25))]:"Noël",
  };
}
function feriesAutour(y){ return {...getFeries(y-1),...getFeries(y),...getFeries(y+1)}; }

function hRef(sal, dateStr) {
  const isCadre = sal?.coef==="Cadre" || sal?.hJour===7;
  if(isCadre) return 7;
  const dow = new Date(dateStr).getDay();
  return dow===5 ? H_VEN : H_NORM;
}
// Alias sans salarié (pour les cas où on n'a pas le salarié)
function hStd(dateStr) {
  const dow = new Date(dateStr).getDay();
  return dow===5 ? H_VEN : H_NORM;
}

// ─── Embauche ─────────────────────────────────────────────────────────────────
// Le salarié est-il en poste pendant la semaine qui commence le lundi lundiStr ?
// (sans date d'embauche renseignée : toujours oui)
function salActifSemaine(s, lundiStr){
  if(!s?.dateEmbauche) return true;
  const ven = fmtDate(addDays(new Date(lundiStr+"T12:00:00"),4));
  return s.dateEmbauche <= ven;
}
// Le salarié est-il en poste pendant le mois ?
function salActifMois(s, moisIdx, annee){
  if(!s?.dateEmbauche) return true;
  const fin = fmtDate(new Date(annee, moisIdx, 0));
  return s.dateEmbauche <= fin;
}
// Jours (lundi → vendredi) d'un salarié pour une semaine.
// Les jours avant la date d'embauche sont marqués "horsContrat" (0 h, pas d'absence).
function creerJours(s, lundi, feries){
  return JOURS.map((_,i)=>{
    const ds=fmtDate(addDays(lundi,i));
    const ferie=feries[ds]||null;
    const base={idx:i,dateStr:ds,ferie,chantier:"",zone:null,zoneForce:null,vehEnt:false};
    if(s.dateEmbauche && ds<s.dateEmbauche){
      return {...base, heures:"0", valide:true, absHeures:"", motifAbs:"", presaisie:false, horsContrat:true};
    }
    const hr=hRef(s, ds);
    if(ferie){
      return {...base, heures:"0", valide:true, absHeures:String(hr), motifAbs:"Jour férié", presaisie:false};
    }
    return {...base, heures:String(hr), valide:false, absHeures:"", motifAbs:"", presaisie:true};
  });
}

// Calcul HS semaine
function calcSemaine(jours) {
  const total = jours.reduce((s,j)=>s+num(j.heures),0);
  const hs25 = Math.max(0, Math.min(total,H_HS50)-H_SEM);
  const hs50 = Math.max(0, total-H_HS50);
  const absH = jours.reduce((s,j)=>s+(parseFloat(j.absHeures)||0),0);
  return {total, hs25, hs50, absH};
}

// ─── Calcul mensuel salarié ───────────────────────────────────────────────────
function calcMois(semaines, salId, moisIdx, annee, salaries) {
  const sal = salaries?.find(s=>s.id===salId);
  const isForfait = sal?.forfait || sal?.coef==="Cadre";
  let hs25=0, hs50=0, paniers=0;
  const trajet=Object.fromEntries(ZONES.map(z=>[z,0]));
  const transport=Object.fromEntries(ZONES.map(z=>[z,0]));
  const primes=[];

  // Absences directement depuis les jours saisis (source de vérité)
  const absRaw = []; // [{motif, heures, dateStr}] — un par jour

  semaines.forEach(sem=>{
    const saisie = sem.saisies?.[salId];
    if(!saisie) return;

    const joursDuMois = (saisie.jours||[]).filter(j=>{
      const d=new Date(j.dateStr);
      return d.getMonth()+1===moisIdx && d.getFullYear()===annee;
    });

    // HS sur la semaine entière (convention bâtiment)
    const r = calcSemaine(saisie.jours||[]);
    hs25 += r.hs25; hs50 += r.hs50;

    joursDuMois.forEach(j=>{
      const h=num(j.heures);
      if(!isForfait && panierJour(j)) paniers++;
      // 0 h travaillée → ni trajet ni transport
      if(h>0 && j.chantier && j.chantier!=="CFA" && j.zone){
        trajet[j.zone]=(trajet[j.zone]||0)+1;
        if(!j.vehEnt) transport[j.zone]=(transport[j.zone]||0)+1;
      }
      const absH=parseFloat(j.absHeures)||0;
      if(absH>0 && j.motifAbs){
        absRaw.push({motif:j.motifAbs, heures:absH, dateStr:j.dateStr});
      }
    });

    // Primes : uniquement si la semaine appartient à ce mois
    // (évite le doublon sur les semaines à cheval)
    if(sem.mois===moisIdx && sem.annee===annee){
      (saisie.primes||[]).forEach(p=>{ if(p.montant||p.libelle) primes.push(p); });
    }
  });

  // Regrouper les absences par plages consécutives du même motif
  // Ex: CP lundi+mardi+mercredi → une entrée "CP: 23.49h du 07/04 au 09/04"
  // Tri par date puis regroupement
  absRaw.sort((a,b)=>a.dateStr.localeCompare(b.dateStr));
  const absEntries=[]; // [{motif, heures, dateDebut, dateFin}]
  absRaw.forEach(ab=>{
    const last=absEntries[absEntries.length-1];
    // Même motif ET jour consécutif (écart ≤ 3 jours pour passer le week-end)
    const isConsecutif = last && last.motif===ab.motif && (()=>{
      const d1=new Date(last.dateFin), d2=new Date(ab.dateStr);
      return (d2-d1)/86400000 <= 3;
    })();
    if(isConsecutif){
      last.heures=Math.round((last.heures+ab.heures)*100)/100;
      last.dateFin=ab.dateStr;
    } else {
      absEntries.push({motif:ab.motif, heures:ab.heures, dateDebut:ab.dateStr, dateFin:ab.dateStr});
    }
  });

  const absH=absEntries.reduce((s,e)=>s+e.heures,0);
  const H = sal?.hMensuel || H_MOIS;

  return {
    H, hs25:Math.round(hs25*100)/100, hs50:Math.round(hs50*100)/100,
    absH:Math.round(absH*100)/100, paniers, trajet, transport,
    absEntries, // [{motif, {heures, dates[]}}]
    primes, isForfait
  };
}

// Formate une entrée d'absence en texte
function fmtAbs(ab){
  const debut=fmtDateFR(ab.dateDebut), fin=fmtDateFR(ab.dateFin);
  const dates=debut===fin ? debut : `du ${debut} au ${fin}`;
  return {heures:ab.heures, motif:ab.motif, dates};
}
// ─── Mini-générateur XLSX autonome (styles, bordures, largeurs, hauteurs exacts) ──
function xlsxCrcTable(){ const t=new Uint32Array(256); for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1; t[n]=c>>>0; } return t; }
const XLSX_CRC = xlsxCrcTable();
function xlsxCrc32(u8){ let c=0xFFFFFFFF; for(let i=0;i<u8.length;i++) c=XLSX_CRC[(c^u8[i])&0xFF]^(c>>>8); return (c^0xFFFFFFFF)>>>0; }
function xlsxZipStore(files){ // files: [{name, data:Uint8Array}] — ZIP "stored" (sans compression)
  const TE=new TextEncoder(); const parts=[]; const central=[]; let offset=0;
  for(const f of files){
    const name=TE.encode(f.name), data=f.data, crc=xlsxCrc32(data);
    const lh=new Uint8Array(30);
    const dv=new DataView(lh.buffer);
    dv.setUint32(0,0x04034b50,true); dv.setUint16(4,20,true); dv.setUint16(8,0,true);
    dv.setUint32(14,crc,true); dv.setUint32(18,data.length,true); dv.setUint32(22,data.length,true);
    dv.setUint16(26,name.length,true);
    parts.push(lh,name,data); central.push({name,crc,size:data.length,offset}); offset+=30+name.length+data.length;
  }
  const cdStart=offset; const cdParts=[];
  for(const e of central){
    const ch=new Uint8Array(46); const dv=new DataView(ch.buffer);
    dv.setUint32(0,0x02014b50,true); dv.setUint16(4,20,true); dv.setUint16(6,20,true); dv.setUint16(10,0,true);
    dv.setUint32(16,e.crc,true); dv.setUint32(20,e.size,true); dv.setUint32(24,e.size,true);
    dv.setUint16(28,e.name.length,true); dv.setUint32(42,e.offset,true);
    cdParts.push(ch,e.name); cdStart===offset; offset+=46+e.name.length;
  }
  const cdSize=offset-cdStart;
  const eocd=new Uint8Array(22); const dv=new DataView(eocd.buffer);
  dv.setUint32(0,0x06054b50,true); dv.setUint16(8,central.length,true); dv.setUint16(10,central.length,true);
  dv.setUint32(12,cdSize,true); dv.setUint32(16,cdStart,true);
  const all=[...parts,...cdParts,eocd];
  const total=all.reduce((s,p)=>s+p.length,0); const out=new Uint8Array(total); let o=0;
  for(const p of all){ out.set(p,o); o+=p.length; }
  return out;
}
const xlsxEsc = s => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
function xlsxColName(c){ let s=""; c++; while(c>0){ const m=(c-1)%26; s=String.fromCharCode(65+m)+s; c=Math.floor((c-1)/26); } return s; }
// Construit le classeur et déclenche le téléchargement
function telechargerXlsx(aoa, merges, styleMap, colW, rowH, fileName){
  const TE=new TextEncoder();
  // Registre de styles
  const fonts=[null]; const fontKey=new Map();
  const fills=[{pattern:"none"},{pattern:"gray125"}]; const fillKey=new Map();
  const borders=[{}]; const borderKey=new Map();
  const numfmts=[]; const numfmtKey=new Map(); let nextNf=164;
  const BUILTIN_Z={"mm-yy":17,"mm-dd-yy":14,"44":44};
  const xfs=[{}]; const xfKey=new Map();
  function styleId(s){
    if(!s) return 0;
    const key=JSON.stringify(s);
    if(xfKey.has(key)) return xfKey.get(key);
    let fid=0;
    if(s.font){ const fk=JSON.stringify(s.font); if(fontKey.has(fk)) fid=fontKey.get(fk); else { fid=fonts.length; fonts.push(s.font); fontKey.set(fk,fid); } }
    let flid=0;
    if(s.fill){ const fk=JSON.stringify(s.fill); if(fillKey.has(fk)) flid=fillKey.get(fk); else { flid=fills.length; fills.push({pattern:"solid",rgb:s.fill.rgb}); fillKey.set(fk,flid); } }
    let bid=0;
    if(s.border){ const bk=JSON.stringify(s.border); if(borderKey.has(bk)) bid=borderKey.get(bk); else { bid=borders.length; borders.push(s.border); borderKey.set(bk,bid); } }
    let nfid=0;
    if(s.z){ if(BUILTIN_Z[s.z]) nfid=BUILTIN_Z[s.z]; else if(numfmtKey.has(s.z)) nfid=numfmtKey.get(s.z); else { nfid=nextNf++; numfmts.push({id:nfid,code:s.z}); numfmtKey.set(s.z,nfid); } }
    const id=xfs.length; xfs.push({fontId:fid,fillId:flid,borderId:bid,numFmtId:nfid,align:s.align||null}); xfKey.set(key,id);
    return id;
  }
  // Chaînes partagées + lignes
  const sst=[]; const sstIdx=new Map();
  const maxc=aoa[0].length;
  let rowsXml="";
  for(let r=0;r<aoa.length;r++){
    const h=rowH[r]; let cells="";
    for(let c=0;c<maxc;c++){
      const v=aoa[r][c];
      const sid=styleId(styleMap.get(r+","+c));
      const ref=xlsxColName(c)+(r+1);
      if(v===null||v===undefined||v===""){ if(sid) cells+=`<c r="${ref}" s="${sid}"/>`; continue; }
      if(typeof v==="number") cells+=`<c r="${ref}"${sid?` s="${sid}"`:""}><v>${v}</v></c>`;
      else { const sv=String(v); let i=sstIdx.get(sv); if(i===undefined){ i=sst.length; sst.push(sv); sstIdx.set(sv,i); } cells+=`<c r="${ref}" t="s"${sid?` s="${sid}"`:""}><v>${i}</v></c>`; }
    }
    rowsXml+=`<row r="${r+1}"${h?` ht="${h}" customHeight="1"`:""}>${cells}</row>`;
  }
  const colsXml=colW.map((w,i)=>w?`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`:"").join("");
  const mergesXml=merges.length?`<mergeCells count="${merges.length}">${merges.map(m=>`<mergeCell ref="${xlsxColName(m.s.c)}${m.s.r+1}:${xlsxColName(m.e.c)}${m.e.r+1}"/>`).join("")}</mergeCells>`:"";
  const sheetXml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView tabSelected="1" workbookViewId="0"><selection activeCell="I1" sqref="I1"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15.75"/><cols>${colsXml}</cols><sheetData>${rowsXml}</sheetData>${mergesXml}</worksheet>`;
  // styles.xml
  const fontsXml=fonts.map(f=>f===null
    ?`<font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>`
    :`<font>${f.bold?"<b/>":""}${f.sz?`<sz val="${f.sz}"/>`:'<sz val="11"/>'}${f.color?`<color rgb="${f.color.rgb}"/>`:'<color theme="1"/>'}<name val="${f.name||"Calibri"}"/><family val="2"/></font>`).join("");
  const fillsXml=fills.map(f=>f.pattern==="solid"?`<fill><patternFill patternType="solid"><fgColor rgb="${f.rgb}"/><bgColor indexed="64"/></patternFill></fill>`:`<fill><patternFill patternType="${f.pattern}"/></fill>`).join("");
  const bside=(side,v)=>!v?`<${side}/>`:`<${side} style="${v.style}"><color indexed="64"/></${side}>`;
  const bordersXml=borders.map(b=>`<border>${bside("left",b.left)}${bside("right",b.right)}${bside("top",b.top)}${bside("bottom",b.bottom)}<diagonal/></border>`).join("");
  const numfmtsXml=numfmts.length?`<numFmts count="${numfmts.length}">${numfmts.map(n=>`<numFmt numFmtId="${n.id}" formatCode="${xlsxEsc(n.code)}"/>`).join("")}</numFmts>`:"";
  const xfsXml=xfs.map((x,i)=>{
    if(i===0) return '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>';
    const attrs=['numFmtId="'+x.numFmtId+'"','fontId="'+x.fontId+'"','fillId="'+x.fillId+'"','borderId="'+x.borderId+'"','xfId="0"'];
    if(x.numFmtId) attrs.push('applyNumberFormat="1"');
    if(x.fontId) attrs.push('applyFont="1"');
    if(x.fillId) attrs.push('applyFill="1"');
    if(x.borderId) attrs.push('applyBorder="1"');
    attrs.push('applyAlignment="1"');
    let al="";
    if(x.align){
      const a=[];
      if(x.align.horizontal) a.push('horizontal="'+x.align.horizontal+'"');
      if(x.align.vertical) a.push('vertical="'+x.align.vertical+'"');
      if(x.align.wrapText) a.push('wrapText="1"');
      al='<alignment '+a.join(" ")+'/>';
    }
    return '<xf '+attrs.join(" ")+'>'+al+'</xf>';
  }).join("");
  const stylesXml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${numfmtsXml}<fonts count="${fonts.length}">${fontsXml}</fonts><fills count="${fills.length}">${fillsXml}</fills><borders count="${borders.length}">${bordersXml}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfsXml}</cellXfs></styleSheet>`;
  const sharedStringsXml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sst.length}" uniqueCount="${sst.length}">${sst.map(s=>`<si><t>${xlsxEsc(s)}</t></si>`).join("")}</sst>`;
  const files=[
    {name:"[Content_Types].xml", data:TE.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`)},
    {name:"_rels/.rels", data:TE.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`)},
    {name:"docProps/core.xml", data:TE.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>HUBERT PEINTURE</dc:creator></cp:coreProperties>`)},
    {name:"docProps/app.xml", data:TE.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Microsoft Excel</Application><HeadingPairs><vt:vector size="2" baseType="variant"><vt:variant><vt:lpstr>Feuilles de calcul</vt:lpstr></vt:variant><vt:variant><vt:i4>1</vt:i4></vt:variant></vt:vector></HeadingPairs><TitlesOfParts><vt:vector size="1" baseType="lpstr"><vt:lpstr>01</vt:lpstr></vt:vector></TitlesOfParts></Properties>`)},
    {name:"xl/workbook.xml", data:TE.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="01" sheetId="1" r:id="rId1"/></sheets></workbook>`)},
    {name:"xl/_rels/workbook.xml.rels", data:TE.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`)},
    {name:"xl/styles.xml", data:TE.encode(stylesXml)},
    {name:"xl/sharedStrings.xml", data:TE.encode(sharedStringsXml)},
    {name:"xl/worksheets/sheet1.xml", data:TE.encode(sheetXml)},
  ];
  const buf=xlsxZipStore(files);
  const blob=new Blob([buf],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob); a.download=fileName;
  document.body.appendChild(a); a.click();
  setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },200);
}

async function genererExcel(moisIdx, annee, semaines, salaries, chantiers, extras) {
  // N° de série Excel d'une date (époque 1899-12-30)
  const toSerial = d => Math.floor((Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())-Date.UTC(1899,11,30))/86400000);
  // Absence pour l'Excel : motif « Férié », date unique = vraie date Excel
  const fmtAbsX = ab => {
    const debut=fmtDateFR(ab.dateDebut), fin=fmtDateFR(ab.dateFin);
    return { heures:ab.heures,
             motif: ab.motif==="Jour férié" ? "Férié" : ab.motif,
             dates: debut===fin ? toSerial(new Date(ab.dateDebut+"T12:00:00")) : `du ${debut} au ${fin}` };
  };
  const semMois = semaines.filter(s=>
    s.annee===annee&&
    (s.mois===moisIdx ||
     (s.saisies&&Object.values(s.saisies)[0]?.jours?.some(j=>{
       const d=new Date(j.dateStr);
       return d.getMonth()+1===moisIdx&&d.getFullYear()===annee;
     }))
    )
  );

  // Structure colonnes (35 colonnes A..AI) :
  // A=Nom/Contrat  B=Coef/TauxH  C=Abattement
  // D=H  E=HS25%  F=HS50%
  // G=AbsHeures  H=AbsMotif  I=AbsDates
  // J=PrimeMontant  K=PrimeLibellé
  // L=PanierQté
  // M..V  = Trajet zones 1..10  (col 12..21)
  // W..AF = Transport zones 1..10 (col 22..31)
  // AG=Acompte  AH=Saisie  AI=Observations
  const NC = 35;
  const aoa = [];
  const merges = [];
  const addM = (r,c,re,ce) => merges.push({s:{r,c},e:{r:re,c:ce}});

  // ── Ligne 1 : titre + période (vraie date, format mm-yy)
  const r1=Array(NC).fill(null);
  r1[0]="Entreprise HUBERT PEINTURE";
  r1[10]=toSerial(new Date(annee,moisIdx-1,1));
  aoa.push(r1);

  // ── Ligne 2 vide
  aoa.push(Array(NC).fill(null));

  // ── Ligne 3 : groupes
  const r3=Array(NC).fill(null);
  r3[0]="SALARIE"; r3[2]="Abattement";
  r3[3]="TEMPS DE TRAVAIL"; r3[6]="ABSENCES"; r3[9]="PRIME";
  r3[11]="Paniers repas"; r3[12]="TRAJET"; r3[22]="TRANSPORT";
  r3[32]="Acompte"; r3[33]="Saisie"; r3[34]="Observations";
  aoa.push(r3);

  // ── Ligne 4 : sous-en-têtes
  const r4=Array(NC).fill(null);
  r4[1]="Coef."; r4[3]="H"; r4[4]="HS 25 %"; r4[5]="HS 50 %";
  r4[6]="nombre heures"; r4[7]="motif"; r4[8]="dates";
  r4[9]="Montant"; r4[10]="Libellé";
  for(let i=0;i<10;i++){r4[12+i]="Zone"; r4[22+i]="Zone";}
  aoa.push(r4);

  // ── Ligne 5 : taux H + numéros zones
  const r5=Array(NC).fill(null);
  r5[0]="contrat "; r5[1]="Taux H"; r5[11]="Qté";
  for(let i=0;i<10;i++){r5[12+i]=i+1; r5[22+i]=i+1;}
  aoa.push(r5);

  // Merges en-têtes
  addM(0,10,0,11);                        // période K1:L1
  addM(0,34,1,34);                        // AI1:AI2
  addM(2,2,4,2);                          // Abattement C3:C5
  addM(2,3,2,5);                          // TEMPS DE TRAVAIL D3:F3
  addM(2,6,2,8);                          // ABSENCES G3:I3
  addM(2,9,2,10);                         // PRIME J3:K3
  addM(2,11,3,11);                        // Paniers L3:L4
  addM(2,12,2,18);                        // TRAJET M3:S3
  addM(2,22,2,31);                        // TRANSPORT W3:AF3
  addM(2,32,4,32); addM(2,33,4,33); addM(2,34,4,34); // Acompte/Saisie/Obs
  addM(3,3,4,3); addM(3,4,4,4); addM(3,5,4,5);
  addM(3,6,4,6); addM(3,7,4,7); addM(3,8,4,8);
  addM(3,9,4,9); addM(3,10,4,10);

  // ── 3 lignes vides après l'en-tête (le modèle démarre les salariés ligne 9)
  aoa.push(Array(NC).fill(null), Array(NC).fill(null), Array(NC).fill(null));
  addM(5,2,7,2);                          // C6:C8

  // ── Données salariés
  let dataRow = 8; // index 0-based dans aoa (ligne 9)
  const blocs = []; // {rNom, rFin} par salarié, pour la mise en forme

  salaries.filter(s=>salActifMois(s,moisIdx,annee)).forEach(sal=>{
    const c  = calcMois(semMois, sal.id, moisIdx, annee, salaries);
    const ex = extras[sal.id]||{};
    const tauxH = (ex.tauxH!==undefined&&ex.tauxH!=='') ? ex.tauxH : sal.tauxH;

    const absEntries = c.absEntries||[];
    const nbAbs    = absEntries.length;
    const nbPrimes = c.primes.length;
    const nbSuppl  = Math.max(0, nbAbs-1, nbPrimes-1);
    const totalLignes = 2 + nbSuppl;

    // ── LIGNE NOM
    const rowNom = Array(NC).fill(null);
    rowNom[0] = sal.nom;
    rowNom[1] = sal.coef ?? null;
    rowNom[2] = sal.abattement ? "OUI" : null;
    aoa.push(rowNom);

    // ── LIGNE DONNÉES
    const rowData = Array(NC).fill(null);
    rowData[0] = sal.contrat;
    rowData[1] = tauxH;
    rowData[3] = c.isForfait ? null : c.H;
    rowData[4] = c.hs25||null;
    rowData[5] = c.hs50||null;
    if(absEntries.length>0){
      const ab=fmtAbsX(absEntries[0]);
      rowData[6]=ab.heures||null; rowData[7]=ab.motif; rowData[8]=ab.dates;
    }
    if(c.primes.length>0){
      rowData[9]=parseFloat(c.primes[0].montant)||null;
      rowData[10]=c.primes[0].libelle||null;
    }
    if(!c.isForfait) rowData[11] = c.paniers||null;
    for(let i=0;i<10;i++){
      rowData[12+i] = c.trajet[i+1]||null;
      rowData[22+i] = c.transport[i+1]||null;
    }
    rowData[32] = ex.acompte||null;
    rowData[33] = ex.saisieArr||null;
    const obs=[];
    if(ex.fraisPro) obs.push(`Rembt frais professionnels ${ex.fraisPro}€`);
    if(ex.obs) obs.push(ex.obs);
    rowData[34] = obs.join(" | ")||null;
    aoa.push(rowData);

    // ── LIGNES SUPPLÉMENTAIRES
    for(let i=0;i<nbSuppl;i++){
      const rowX = Array(NC).fill(null);
      if(i+1<absEntries.length){
        const ab=fmtAbsX(absEntries[i+1]);
        rowX[6]=ab.heures||null; rowX[7]=ab.motif; rowX[8]=ab.dates;
      }
      if(i+1<c.primes.length){
        rowX[9]=parseFloat(c.primes[i+1].montant)||null;
        rowX[10]=c.primes[i+1].libelle||null;
      }
      aoa.push(rowX);
    }

    // ── LIGNE VIDE de séparation
    aoa.push(Array(NC).fill(null));

    // ── Merge pour ce salarié : uniquement la colonne Abattement (C)
    const rNom  = dataRow;
    const rFin  = dataRow+totalLignes-1;
    addM(rNom,2,rFin+1,2);
    blocs.push({ rNom, rFin });

    dataRow += totalLignes + 1; // +1 pour la ligne vide
  });

  // ── Mise en forme fidèle au modèle « Saisie EV » ──
  const SM = new Map(); // "r,c" -> style {font, fill, border, align, z}
  const setS = (r,c,s) => SM.set(r+","+c, s);
  const addB = (r,c,b) => { const k=r+","+c; const cur=SM.get(k)||{}; cur.border=Object.assign({},cur.border,b); SM.set(k,cur); };
  const YEL  = { rgb:"FFFFFFCC" };
  const F = {
    title:{ bold:true, sz:26, name:"Calibri" },
    hdr:  { bold:true, sz:12, name:"Calibri" },
    hdr9: { sz:9,  name:"Calibri" },
    hdr11:{ sz:11, name:"Calibri" },
    reg:  { sz:12, name:"Calibri" },
    reg10:{ sz:10, name:"Calibri" },
    nom:  { bold:true, sz:12, name:"Calibri", color:{ rgb:"FF000000" } },
    coef: { bold:true, sz:10, name:"Calibri" },
    red:  { sz:12, name:"Calibri", color:{ rgb:"FFFF0000" } },
    red11:{ sz:11, name:"Calibri", color:{ rgb:"FFFF0000" } },
  };
  const AL_C = { horizontal:"center", vertical:"center" };
  const AL_CW= { horizontal:"center", vertical:"center", wrapText:true };
  const AL_L = { horizontal:"left",   vertical:"center" };
  const MED  = { style:"medium" };
  const THIN = { style:"thin" };
  const EUR  = '#,##0 "€";[Red]\\-#,##0 "€"';
  // Bordures fidèles au modèle : [gauche, droite] par colonne ('M' medium, 'T' thin, '-' rien), couleur auto (noir)
  const B_HDR= [["M","M"],["M","M"],["M","M"],["M","T"],["T","T"],["T","M"],["M","T"],["T","T"],["T","M"],["M","-"],["-","M"],["M","M"],["M","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","-"],["T","T"],["T","M"],["M","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","M"],["M","M"],["M","M"],["M","M"]];
  const B_DATA=[["-","-"],["M","M"],["M","M"],["M","T"],["T","T"],["T","M"],["M","T"],["T","T"],["T","M"],["T","T"],["T","-"],["M","M"],["M","T"],["T","T"],["T","T"],["T","T"],["-","T"],["T","-"],["T","T"],["T","-"],["T","-"],["T","-"],["M","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","T"],["T","M"],["-","M"],["T","-"],["M","M"]];
  const bside = v => v==="M"?MED:v==="T"?THIN:undefined;
  const bside0 = v => v;

  // Lignes 1-2 : seules certaines cellules sont stylées dans le modèle
  setS(0,0,{ font:F.title });
  setS(0,1,{ font:F.hdr });
  setS(0,2,{ font:F.hdr, align:AL_C });
  setS(0,9,{ font:F.reg, align:{horizontal:"right"} });
  setS(0,10,{ font:F.reg, fill:YEL, align:AL_C, z:"mm-yy" });
  setS(0,11,{ font:F.reg, fill:YEL, align:AL_C });
  setS(0,34,{ font:F.hdr, align:AL_C });
  setS(1,0,{ font:F.hdr });
  setS(1,1,{ font:F.hdr });
  setS(1,2,{ font:F.hdr, align:AL_C });
  setS(1,7,{ font:F.reg, align:{horizontal:"right"} });
  setS(1,8,{ font:F.reg, align:{horizontal:"right"} });
  setS(1,9,{ font:F.reg, align:{horizontal:"right"} });
  setS(1,34,{ font:F.hdr, align:AL_C, border:{ bottom:MED } });

  // En-têtes lignes 3-5 : spec exacte relevée sur le modèle Saisie EV ([bold,sz,wrap,L,R,T,B] par ligne, M=medium T=thin)
  const HDR=[
  [[1,12,0,"M","M","M","-"],[1,12,0,"M","M","-","-"],[0,12,0,"M","M","-","M"]],
  [[1,12,0,"M","M","M","-"],[0,10,1,"M","M","-","-"],[0,10,1,"M","M","-","M"]],
  [[0,9,0,"M","M","M","-"],[0,12,0,"M","M","-","-"],[0,12,0,"M","M","-","M"]],
  [[1,12,0,"M","T","M","T"],[0,12,1,"M","T","T","-"],[0,12,0,"M","T","T","M"]],
  [[1,12,0,"T","T","M","T"],[0,12,1,"T","T","T","-"],[0,12,0,"T","T","T","M"]],
  [[1,12,0,"T","M","M","T"],[0,12,1,"T","M","T","-"],[0,12,0,"T","M","T","M"]],
  [[1,12,0,"M","T","M","T"],[0,12,1,"M","T","T","-"],[0,12,0,"M","T","T","M"]],
  [[1,12,0,"T","T","M","T"],[0,12,1,"T","T","T","-"],[0,12,0,"T","T","T","M"]],
  [[1,12,0,"T","M","M","T"],[0,12,1,"T","M","T","-"],[0,12,0,"T","M","T","M"]],
  [[1,12,0,"-","-","M","T"],[0,12,1,"M","-","T","-"],[0,12,0,"M","-","T","M"]],
  [[1,12,0,"-","M","M","T"],[0,12,1,"-","M","T","-"],[0,12,0,"-","M","T","M"]],
  [[1,12,1,"M","M","M","-"],[0,12,0,"M","M","T","-"],[0,12,0,"M","M","-","M"]],
  [[1,12,0,"M","-","M","-"],[0,12,1,"M","T","T","T"],[0,12,1,"M","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","-","T","T"],[0,12,1,"T","-","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","M","M","-"],[0,12,1,"T","M","T","T"],[0,12,1,"T","M","T","M"]],
  [[1,12,0,"M","-","M","-"],[0,12,1,"M","T","T","T"],[0,12,1,"M","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[1,12,0,"-","-","M","-"],[0,12,1,"T","T","T","T"],[0,12,1,"T","T","T","M"]],
  [[0,11,0,"-","M","M","-"],[0,12,0,"T","M","T","T"],[0,12,0,"T","M","T","M"]],
  [[0,12,0,"M","M","M","T"],[0,12,0,"M","M","T","T"],[0,12,0,"M","M","T","M"]],
  [[0,12,0,"M","M","M","T"],[0,12,0,"M","M","T","T"],[0,12,0,"M","M","T","M"]]
  ];
  for(let c=0;c<NC;c++){
    for(let rr=0;rr<3;rr++){
      const [b,sz,wr,L,R,T,B]=HDR[c][rr];
      setS(2+rr,c,{ font:{ bold:!!b, sz, name:"Calibri" },
        align:{ horizontal:"center", vertical:"center", wrapText: wr?true:undefined },
        border:{ left:bside(L), right:bside(R), top:bside(T), bottom:bside(B) } });
    }
  }

  // Données : remplissage jaune + bordures, de la 1re ligne salarié à la fin
  const nomRows = new Set(blocs.map(b=>b.rNom));
  for(const r of [5,6,7]){ // 3 lignes vides : seules A et C ont des bordures horizontales medium
    for(let c=0;c<NC;c++){
      const [l,rr]=B_HDR[c];
      const vert = c>=3 ? { left:bside(l), right:bside(rr) } : (c===0||c===2 ? { right: c===0?MED:THIN } : {});
      setS(r,c,{ border:{ ...vert, top: (r===5&&(c===0||c===2))?MED:undefined, bottom: c===2?THIN:undefined } });
    }
    setS(r,0,{ font:F.hdr, border:{ right:MED, top: r===5?MED:undefined } });
    setS(r,1,{ font:F.reg10, align:AL_C });
  }
  for(let r=8;r<aoa.length;r++){
    for(let c=0;c<NC;c++){
      const empty = aoa[r][c]===null||aoa[r][c]===undefined||aoa[r][c]==="";
      let f=F.reg, al=AL_C, z=null;
      if(empty && c!==8 && c!==9){ f=null; al=null; }
      if(c===0){ f = nomRows.has(r) ? F.nom : null; al = nomRows.has(r) ? null : AL_L; }
      else if(c===1){ f = nomRows.has(r) ? F.coef : F.reg10; }
      else if(c>=6 && c<=8){ f=F.red; if(c===6) al=AL_C; if(c===8){ al=AL_L; z="mm-dd-yy"; } }
      else if(c===9){ z = (aoa[r][c]!==null&&aoa[r][c]!=="") ? EUR : "44"; }   // Montant prime en €
      else if(c===32){ f=F.red; }
      else if(c===33){ f=F.red11; }
      const [l,rr]=B_DATA[c];
      const isNom = nomRows.has(r);
      const tb = c===0 ? {} : (isNom ? { top:THIN, ...(c===2?{bottom:THIN}:{}) } : { top:THIN, bottom:THIN });
      setS(r,c,{ font:f, fill:YEL, align:al, border:{ left:bside(l), right:bside(rr), ...tb }, z });
    }
  }

  // Cadre medium (gras) autour de chaque bloc salarié : de la ligne nom à la ligne vide incluse, A..AI
  for(const b of blocs){
    const rEnd = b.rFin+1;
    for(let c=0;c<NC;c++){ addB(b.rNom,c,{top:MED}); addB(rEnd,c,{bottom:MED}); }
    for(let r=b.rNom;r<=rEnd;r++){ addB(r,0,{left:MED}); addB(r,NC-1,{right:MED}); }
  }

  // Hauteurs de lignes du modèle : ligne 1 = 33.75, lignes 2, 3, 5 et lignes de séparation = 16.5
  const rowH = { 0:33.75, 1:16.5, 2:16.5, 4:16.5 };
  for(const b of blocs) rowH[b.rFin+1]=16.5;

  // Largeurs de colonnes exactes du modèle
  const colW = [
    24.28515625, 9.28515625, 5, 8.42578125, 9.28515625, 9.140625,
    10.85546875, 16.140625, 37, 12.42578125, 19.7109375, 11.7109375,
    ...Array(20).fill(6.7109375),
    12.85546875, null, 34.85546875
  ];

  telechargerXlsx(aoa, merges, SM, colW, rowH, `Saisie EV ${String(moisIdx).padStart(2,"0")}-${annee}.xlsx`);
}

// ═══════════════════════════════════════════════════════════════════════════════
// APP
// ═══════════════════════════════════════════════════════════════════════════════
export default function App() {
  const now = new Date();
  const [annee, setAnnee]         = useState(now.getFullYear());
  const [mois, setMois]           = useState(now.getMonth()+1);
  const [semaines, setSemaines]   = useState([]);
  const [salaries, setSalaries]   = useState(SALARIES_DEFAUT);
  const [chantiers, setChantiers] = useState([]);
  const [extras, setExtras]       = useState({}); // {salId:{acompte,saisieArr,fraisPro,obs,tauxH}}
  const [config, setConfig]       = useState({}); // {depot:{lat,lng,regle}}
  const [vue, setVue]             = useState("saisie");
  const [semId, setSemId]         = useState(null);
  const [salId, setSalId]         = useState(1);
  const [toast, setToast]         = useState({msg:"",ok:true});
  const [syncing, setSyncing]     = useState(true);
  const [newSem, setNewSem]       = useState({num:getISOWeek(now),annee:now.getFullYear()});
  const [newCh, setNewCh]         = useState({nom:"",ville:"",km:"",zone:""});
  const [chFiltre, setChFiltre]   = useState("");
  const [voirArchives, setVoirArchives] = useState(false);
  const [placeChId, setPlaceChId] = useState(null);   // chantier en attente de placement sur la carte
  const [focusCarte, setFocusCarte] = useState(null); // {lat,lng,t} pour centrer la carte
  const [carteVersion, setCarteVersion] = useState(0); // force le redessin si un déplacement est annulé
  const [geoLoading, setGeoLoading] = useState(false);
  // Modal absence
  const [modalAbs, setModalAbs]   = useState(null); // {semId,salId,jourIdx,manquant}

  // ─── Persistence ──────────────────────────────────────────────────────────
  useEffect(()=>{
    async function load(){
      // Essai Firebase d'abord
      const data=await fbLoad();
      const src=data||JSON.parse(localStorage.getItem(SK)||localStorage.getItem("hubert_paie_v5")||localStorage.getItem("hubert_paie_v4")||"{}");
      if(src.semaines) setSemaines(src.semaines);
      if(src.salaries) setSalaries(src.salaries);
      if(src.chantiers)setChantiers(src.chantiers);
      if(src.extras)   setExtras(src.extras);
      if(src.config)   setConfig(src.config);
      setSyncing(false);
    }
    load();
  },[]);

  useEffect(()=>{
    if(syncing)return;
    const d={semaines,salaries,chantiers,extras,config};
    localStorage.setItem(SK,JSON.stringify(d));
    fbSave(d);
  },[semaines,salaries,chantiers,extras,config]);

  function toast_(msg,ok=true){setToast({msg,ok});setTimeout(()=>setToast({msg:"",ok:true}),3000);}

  // ─── Semaines ─────────────────────────────────────────────────────────────
  const semMois = semaines.filter(s=>
    s.annee===annee&&
    (s.mois===mois ||
     (s.saisies&&Object.values(s.saisies)[0]?.jours?.some(j=>{
       const d=new Date(j.dateStr);
       return d.getMonth()+1===mois&&d.getFullYear()===annee;
     }))
    )
  );
  const semaine = semaines.find(s=>s.id===semId);
  const sal     = salaries.find(s=>s.id===salId);
  // Salariés présents sur la semaine sélectionnée
  const salSem  = semaine ? salaries.filter(s=>semaine.saisies?.[s.id]) : salaries;
  const idxSal  = salSem.findIndex(s=>s.id===salId);
  // Salariés en poste sur le mois affiché (récap)
  const salMois = salaries.filter(s=>salActifMois(s,mois,annee));

  function ajouterSemaine(){
    if(semaines.find(s=>s.numSem===newSem.num&&s.annee===newSem.annee)){
      toast_("Semaine déjà existante",false); return;
    }
    const lundi=isoWeekToMonday(newSem.annee,newSem.num);
    const lundiStr=fmtDate(lundi);
    const feries=feriesAutour(newSem.annee);
    const moisSem = addDays(lundi,2).getMonth()+1;
    const sem={
      id:`${newSem.annee}-S${newSem.num}`,
      numSem:newSem.num, annee:newSem.annee,
      mois:moisSem, lundi:lundiStr,
      // Seulement les salariés déjà embauchés cette semaine
      saisies: Object.fromEntries(
        salaries.filter(s=>salActifSemaine(s,lundiStr))
                .map(s=>[s.id, {jours:creerJours(s,lundi,feries), absences:[], primes:[]}])
      )
    };
    setSemaines(p=>[...p,sem].sort((a,b)=>a.annee!==b.annee?a.annee-b.annee:a.numSem-b.numSem));
    setSemId(sem.id);
    toast_(`Semaine ${newSem.num} ajoutée ✓`);
  }

  // Ajoute (ou met à jour) un salarié dans toutes les semaines existantes
  // à partir de sa date d'embauche. Ne touche pas aux jours déjà saisis
  // après l'embauche.
  function rattacherSalarie(s){
    setSemaines(p=>p.map(sem=>{
      const actif=salActifSemaine(s,sem.lundi);
      const existe=sem.saisies?.[s.id];
      if(!actif){
        if(!existe) return sem;
        const saisies={...sem.saisies}; delete saisies[s.id];
        return {...sem,saisies};
      }
      const lundi=new Date(sem.lundi+"T12:00:00");
      const neufs=creerJours(s,lundi,feriesAutour(sem.annee));
      if(!existe){
        return {...sem,saisies:{...sem.saisies,[s.id]:{jours:neufs,absences:[],primes:[]}}};
      }
      const jours=(existe.jours||[]).map((j,i)=>{
        const n=neufs[i]; if(!n) return j;
        if(n.horsContrat) return {...j,...n};   // avant embauche
        if(j.horsContrat) return n;            // date d'embauche avancée
        return j;                              // saisie existante conservée
      });
      return {...sem,saisies:{...sem.saisies,[s.id]:{...existe,jours}}};
    }));
  }

  // ─── Mise à jour saisie ───────────────────────────────────────────────────
  function updateJour(semId, salId, jourIdx, field, val){
    setSemaines(p=>p.map(sem=>{
      if(sem.id!==semId)return sem;
      const saisie=sem.saisies[salId];
      const jours=saisie.jours.map((j,i)=>i===jourIdx?{...j,[field]:val}:j);
      return{...sem,saisies:{...sem.saisies,[salId]:{...saisie,jours}}};
    }));
  }

  function updateSaisie(semId, salId, field, val){
    setSemaines(p=>p.map(sem=>{
      if(sem.id!==semId)return sem;
      return{...sem,saisies:{...sem.saisies,[salId]:{...sem.saisies[salId],[field]:val}}};
    }));
  }

  // Validation des heures d'un jour — gère toutes les règles automatiquement
  function validerHeures(semId, salId, jourIdx){
    const sem=semaines.find(s=>s.id===semId);
    const saisie=sem?.saisies[salId];
    const jour=saisie?.jours[jourIdx];
    const salaire=salaries.find(s=>s.id===salId);
    if(!jour||!salaire)return;
    if(jour.horsContrat)return;

    const h=num(jour.heures);
    const ref=hRef(salaire, jour.dateStr);

    // Jour férié → 0h par défaut, mais si on saisit des heures c'est exceptionnel
    if(jour.ferie){
      if(h===0){
        setSemaines(p=>p.map(s=>{
          if(s.id!==semId)return s;
          const sa=s.saisies[salId];
          const jours=sa.jours.map((jj,ii)=>ii===jourIdx?{...jj,valide:true,absHeures:String(ref),motifAbs:"Jour férié"}:jj);
          return{...s,saisies:{...s.saisies,[salId]:{...sa,jours}}};
        }));
      } else {
        setSemaines(p=>p.map(s=>{
          if(s.id!==semId)return s;
          const sa=s.saisies[salId];
          const jours=sa.jours.map((jj,ii)=>ii===jourIdx?{...jj,valide:true,absHeures:"",motifAbs:""}:jj);
          return{...s,saisies:{...s.saisies,[salId]:{...sa,jours}}};
        }));
      }
      return;
    }

    // CFA → validé, pas d'absence, pas de panier/trajet
    if(jour.chantier==="CFA"){
      updateJour(semId,salId,jourIdx,"valide",true);
      updateJour(semId,salId,jourIdx,"absHeures","");
      updateJour(semId,salId,jourIdx,"motifAbs","");
      return;
    }

    // Si heures = référence → valide, supprime toute absence sur ce jour
    if(Math.round(h*100)===Math.round(ref*100)){
      setSemaines(p=>p.map(s=>{
        if(s.id!==semId)return s;
        const sa=s.saisies[salId];
        const jours=sa.jours.map((j,i)=>i===jourIdx?{...j,valide:true,absHeures:"",motifAbs:""}:j);
        // Supprimer aussi les absences liées à ce jour dans la liste
        const absences=(sa.absences||[]).filter(a=>a.dateStr!==jour.dateStr);
        return{...s,saisies:{...s.saisies,[salId]:{...sa,jours,absences}}};
      }));
      return;
    }

    // Si heures > référence → HS, valide sans absence
    if(h>ref){
      updateJour(semId,salId,jourIdx,"valide",true);
      updateJour(semId,salId,jourIdx,"absHeures","");
      updateJour(semId,salId,jourIdx,"motifAbs","");
      return;
    }

    // Si heures < référence → vérifier si le total semaine atteint quand même 35h
    // (ex: récup d'heures, décalage sur d'autres jours)
    const totalSem = saisie.jours.reduce((acc,j,i)=>{
      const hj = i===jourIdx ? h : num(j.heures);
      return acc+(j.ferie?0:hj);
    },0);

    if(Math.round(totalSem*100)>=Math.round(H_SEM*100)){
      // 35h atteintes sur la semaine → pas d'absence
      setSemaines(p=>p.map(s=>{
        if(s.id!==semId)return s;
        const sa=s.saisies[salId];
        const jours=sa.jours.map((j,i)=>i===jourIdx?{...j,valide:true,absHeures:"",motifAbs:""}:j);
        const absences=(sa.absences||[]).filter(a=>a.dateStr!==jour.dateStr);
        return{...s,saisies:{...s.saisies,[salId]:{...sa,jours,absences}}};
      }));
      return;
    }

    // Heures < référence ET total < 35h → demander motif d'absence
    const manquant=Math.round((ref-h)*100)/100;
    setModalAbs({semId,salId,jourIdx,manquant,dateStr:jour.dateStr,hRef:ref});
  }

  // ─── Géolocalisation chantier ─────────────────────────────────────────────
  const depot = config.depot || DEPOT_DEFAUT;
  async function geocoder(q){
    const res=await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=1&countrycodes=fr`,
      {headers:{"Accept-Language":"fr"}});
    const data=await res.json();
    return data.length?{lat:parseFloat(data[0].lat),lng:parseFloat(data[0].lon),adresseGeo:data[0].display_name}:null;
  }
  async function ajouterChantier(){
    const nom=newCh.nom.trim(), ville=newCh.ville.trim();
    const kmSaisi=String(newCh.km).trim()!==""?num(newCh.km):null;
    const zoneSaisie=newCh.zone?+newCh.zone:null;
    if(!nom){toast_("Nom du chantier requis",false);return;}
    if(!ville&&kmSaisi===null&&!zoneSaisie){toast_("Indiquez la ville, la distance ou la zone",false);return;}
    if(chantiers.some(c=>!c.archive&&c.nom.toLowerCase()===nom.toLowerCase())){toast_("Ce chantier existe déjà",false);return;}
    setGeoLoading(true);
    // Position sur la carte (si la ville est connue) — ne bloque pas si la distance ou la zone est saisie
    let geo=null;
    if(ville){
      try{ geo=await geocoder(`${nom} ${ville} France`) || await geocoder(`${ville} France`); }catch(e){ geo=null; }
    }
    setGeoLoading(false);
    let km=null, zone=null, source="";
    if(zoneSaisie){ zone=zoneSaisie; km=kmSaisi!==null?kmSaisi:(geo?distKm(depot,geo):null); source="zone saisie"; }
    else if(kmSaisi!==null){ km=kmSaisi; zone=zoneFromKm(km); source="distance saisie"; }
    else if(geo){ km=distKm(depot,geo); zone=zoneFromKm(km); source="calculée"; }
    else { toast_("Ville introuvable — saisissez la distance ou la zone",false); return; }
    const ch={id:Date.now().toString(),nom,ville,zone,
      km:km!==null?Math.round(km*10)/10:null,
      lat:geo?geo.lat:null,lng:geo?geo.lng:null,adresseGeo:geo?geo.adresseGeo:"",
      zoneCorrigee:!!zoneSaisie, kmManuel:kmSaisi!==null, source};
    setChantiers(p=>[...p,ch].sort((a,b)=>a.nom.localeCompare(b.nom)));
    setNewCh({nom:"",ville:"",km:"",zone:""});
    toast_(`✓ ${ch.nom} — Zone ${zone}${ch.km!==null?` (${ch.km} km à vol d'oiseau)`:""}`);
  }
  // Position précise d'un chantier (glissé ou placé sur la carte) → distance et zone recalculées
  function positionnerChantier(id, pos){
    const c=chantiers.find(x=>x.id===id); if(!c)return;
    const km=Math.round(distKm(depot,pos)*10)/10, zone=zoneFromKm(km);
    const avant=c.zone?` (avant : zone ${c.zone}${c.km!=null?`, ${c.km} km`:""})`:"";
    if(!window.confirm(`Nouvelle position de "${c.nom}" :\n${km} km à vol d'oiseau → zone ${zone}${avant}\n\nEnregistrer ?\n(Les jours déjà saisis gardent leur zone ; la nouvelle zone sert pour les prochains jours.)`)){
      setCarteVersion(v=>v+1); return;
    }
    setChantiers(p=>p.map(x=>x.id===id?{...x,lat:pos.lat,lng:pos.lng,km,zone,zoneCorrigee:false,kmManuel:false,source:"placé sur la carte"}:x));
    setPlaceChId(null);
    toast_(`✓ ${c.nom} — Zone ${zone} (${km} km)`);
  }
  // Retirer un chantier de la liste : il reste lisible dans les semaines déjà saisies
  function archiverChantier(c){
    if(!window.confirm(`Retirer "${c.nom}" de la liste des chantiers ?\n\nLes semaines déjà saisies ne sont pas modifiées (heures, zones, trajets).`))return;
    setChantiers(p=>p.map(x=>x.id===c.id?{...x,archive:true}:x));
    toast_(`"${c.nom}" retiré de la liste`);
  }
  function restaurerChantier(c){
    setChantiers(p=>p.map(x=>x.id===c.id?{...x,archive:false}:x));
    toast_(`"${c.nom}" remis dans la liste`);
  }
  function supprimerDefinitif(c){
    const utilise=semaines.some(sem=>Object.values(sem.saisies||{}).some(sa=>(sa.jours||[]).some(j=>j.chantier===c.id)));
    const msg=utilise
      ? `"${c.nom}" apparaît dans des semaines déjà saisies.\nLes zones, trajets et paniers de ces semaines restent justes, mais le nom du chantier n'y sera plus affiché.\n\nSupprimer définitivement ?`
      : `Supprimer définitivement "${c.nom}" ?`;
    if(!window.confirm(msg))return;
    setChantiers(p=>p.filter(x=>x.id!==c.id));
    toast_(`"${c.nom}" supprimé`);
  }
  // Recalcule la zone des chantiers à partir de la position du dépôt (hors zones/distances saisies à la main)
  function recalculerZones(){
    const cibles=chantiers.filter(c=>c.lat&&c.lng&&!c.zoneCorrigee&&!c.kmManuel);
    if(!cibles.length){toast_("Aucun chantier à recalculer");return;}
    const changes=cibles.map(c=>{const km=distKm(depot,c);return{c,km,z:zoneFromKm(km)};}).filter(x=>x.z!==x.c.zone);
    if(!window.confirm(`Recalculer la distance des ${cibles.length} chantiers positionnés depuis le dépôt ?\n${changes.length} changeraient de zone.\n\nSeuls les prochains jours saisis utiliseront la nouvelle zone : les semaines déjà saisies ne changent pas.`))return;
    setChantiers(p=>p.map(c=>{
      if(!c.lat||!c.lng||c.zoneCorrigee||c.kmManuel)return c;
      const km=distKm(depot,c);return{...c,km:Math.round(km*10)/10,zone:zoneFromKm(km)};
    }));
    toast_(`Zones recalculées — ${changes.length} modifiée(s)`);
  }

  // ─── RENDU ────────────────────────────────────────────────────────────────
  const saisieAct = semaine?.saisies[salId];
  const calcSem   = saisieAct ? calcSemaine(saisieAct.jours||[]) : null;

  return (
    <div style={CSS.root}>
      {/* HEADER */}
      <div style={CSS.header} className="no-print">
        <div style={CSS.headerL}>
          <div style={CSS.logo}>H</div>
          <div>
            <div style={CSS.htitle}>HUBERT PEINTURE</div>
            <div style={CSS.hsub}>Variables de paie</div>
          </div>
        </div>
        <div style={CSS.headerR}>
          {syncing&&<span style={CSS.syncBadge}>⏳</span>}
          <select style={CSS.hsel} value={mois} onChange={e=>setMois(+e.target.value)}>
            {MOIS.map((m,i)=><option key={i} value={i+1}>{m}</option>)}
          </select>
          <select style={CSS.hsel} value={annee} onChange={e=>setAnnee(+e.target.value)}>
            {[2025,2026,2027,2028].map(a=><option key={a}>{a}</option>)}
          </select>
        </div>
      </div>

      {/* NAV */}
      <div style={CSS.nav} className="no-print">
        {[["saisie","📝 Saisie"],["recap","📊 Récap"],["chantiers","📍 Chantiers"],["salaries","👷 Salariés"]].map(([k,l])=>(
          <button key={k} style={{...CSS.navBtn,...(vue===k?CSS.navOn:{})}} onClick={()=>setVue(k)}>{l}</button>
        ))}
      </div>

      {toast.msg&&<div style={{...CSS.toast,...(!toast.ok?CSS.toastErr:{})}}>{toast.msg}</div>}

      {/* ══ SAISIE ══ */}
      {vue==="saisie"&&(
        <div style={CSS.body}>
          <div style={CSS.saisieLayout}>

            {/* COLONNE 1 : Semaines */}
            <div style={CSS.col1}>
              <div style={CSS.col1Title}>Semaines — {MOIS[mois-1]} {annee}</div>
              <div style={CSS.semAddBox}>
                <div style={{display:"flex",gap:4,alignItems:"center"}}>
                  <div style={CSS.field}>
                    <label style={CSS.label}>Sem.</label>
                    <input type="number" min="1" max="53" style={{...CSS.input,width:46}} value={newSem.num}
                      onChange={e=>setNewSem(p=>({...p,num:+e.target.value}))}/>
                  </div>
                  <div style={CSS.field}>
                    <label style={CSS.label}>Année</label>
                    <select style={{...CSS.input,width:68}} value={newSem.annee} onChange={e=>setNewSem(p=>({...p,annee:+e.target.value}))}>
                      {[2025,2026,2027,2028].map(a=><option key={a}>{a}</option>)}
                    </select>
                  </div>
                  <button style={{...CSS.btnPrimary,marginTop:14}} onClick={ajouterSemaine}>+</button>
                </div>
                {newSem.num&&newSem.annee&&(()=>{
                  const l=isoWeekToMonday(newSem.annee,newSem.num);
                  return <div style={{fontSize:9,color:"#888",marginTop:3}}>{fmtJour(l)} → {fmtJour(addDays(l,4))}</div>;
                })()}
              </div>
              <div style={CSS.semList}>
                {semMois.length===0&&<div style={{fontSize:10,color:"#bbb",padding:6}}>Aucune semaine</div>}
                {semMois.map(s=>{
                  const fiches=Object.values(s.saisies||{});
                  const ok=fiches.filter(sa=>(sa.jours||[]).every(j=>j.valide||!!j.ferie)).length;
                  const complete=fiches.length>0&&ok===fiches.length;
                  return(
                  <button key={s.id}
                    style={{...CSS.semBtn,...(complete?{borderLeft:"5px solid #27ae60"}:{borderLeft:"5px solid #f39c12"}),...(semId===s.id?CSS.semBtnOn:{})}}
                    onClick={()=>setSemId(s.id)}>
                    <div style={{fontWeight:600}}>S{s.numSem} {complete?"✓":""}</div>
                    <div style={{fontSize:9,opacity:.7}}>{fmtJour(new Date(s.lundi))}</div>
                    <div style={{fontSize:9,fontWeight:700,color:complete?"#27ae60":"#b9770e"}}>{ok}/{fiches.length} validées</div>
                  </button>
                  );
                })}
              </div>
            </div>

            {/* COLONNE 2 : Salariés */}
            <div style={CSS.col2}>
              <div style={CSS.col2Title}>Salariés</div>
              <div style={CSS.salList}>
                {!semaine&&<div style={{fontSize:10,color:"#bbb",padding:10}}>Sélectionnez une semaine</div>}
                {semaine&&salSem.map(s=>{
                  const sai=semaine.saisies[s.id];
                  const done=sai?.jours.every(j=>j.valide||!!j.ferie);
                  const reste=(sai?.jours||[]).filter(j=>!(j.valide||j.ferie)).length;
                  return(
                    <div key={s.id} style={{...CSS.salCard,
                        ...(done?{background:"#e9f7ef",borderLeft:"5px solid #27ae60"}:{background:"#fffaf0",borderLeft:"5px solid #f39c12"}),
                        ...(salId===s.id?CSS.salOn:{})}}
                      onClick={()=>setSalId(s.id)}>
                      <div style={{flex:1}}>
                        <div style={CSS.salNom}>{s.nom}</div>
                        <div style={{fontSize:9,color:"#aaa"}}>{s.contrat} · {s.coef}</div>
                      </div>
                      {done
                        ? <span style={{fontSize:9,fontWeight:800,color:"#fff",background:"#27ae60",borderRadius:10,padding:"2px 7px",whiteSpace:"nowrap"}}>✓ VALIDÉE</span>
                        : <span style={{fontSize:9,fontWeight:700,color:"#b9770e",whiteSpace:"nowrap"}}>{reste} j. à valider</span>}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* COLONNE 3 : Formulaire */}
            <div style={CSS.col3}>
              {(!semaine||!sal||!saisieAct)&&<Vide icone="📋" texte="Sélectionnez une semaine et un salarié"/>}
              {semaine&&sal&&saisieAct&&(()=>{
                const ficheOk=saisieAct.jours.every(j=>j.valide||!!j.ferie);
                const resteJ=saisieAct.jours.filter(j=>!(j.valide||j.ferie)).length;
                return(
                <div style={{...CSS.formCard,border:`3px solid ${ficheOk?"#27ae60":"#f39c12"}`}}>
                  <div style={{margin:"-2px -2px 8px",padding:"8px 12px",borderRadius:6,fontWeight:800,fontSize:13,letterSpacing:.3,
                    display:"flex",alignItems:"center",gap:8,
                    background:ficheOk?"#27ae60":"#fef5e7",color:ficheOk?"#fff":"#9a5b00"}}>
                    {ficheOk
                      ? <>✅ FICHE VALIDÉE — {sal.nom} — semaine {semaine.numSem}</>
                      : <>⏳ Fiche en cours — {resteJ} jour{resteJ>1?"s":""} à valider (bouton OK de chaque jour ou « ✓ tout »)</>}
                  </div>
                  {/* En-tête salarié */}
                  <div style={CSS.formHead}>
                    <div>
                      <div style={CSS.formNom}>{sal.nom}</div>
                      <div style={CSS.formSub}>{sal.contrat} · Coef. {sal.coef}{sal.tauxH?` · ${sal.tauxH}€/h`:""} · S{semaine.numSem}</div>
                    </div>
                    <div style={{display:"flex",gap:10,alignItems:"center"}}>
                      {/* Actions globales semaine */}
                      <div style={{display:"flex",gap:6,alignItems:"center",background:"#f8fafc",borderRadius:7,padding:"4px 8px",border:"1px solid #e0e6f0"}}>

                        {/* Bouton 35h : remplit et valide toute la semaine */}
                        {(()=>{
                          const jt=saisieAct.jours.filter(j=>!j.ferie&&!j.horsContrat);
                          // Coché seulement si tous les jours sont validés ET aux heures normales (= 35 h)
                          const toutValide=jt.length>0&&jt.every(j=>j.valide&&Math.round(num(j.heures)*100)===Math.round(hRef(sal,j.dateStr)*100));
                          const modifie=jt.some(j=>j.valide&&Math.round(num(j.heures)*100)!==Math.round(hRef(sal,j.dateStr)*100));
                          return(
                            <button
                              title={toutValide?"Semaine validée — cliquer pour annuler la validation et modifier les heures":"Valider semaine complète 35h"}
                              style={{fontSize:10,padding:"3px 8px",borderRadius:5,cursor:"pointer",fontWeight:700,
                                border:`1.5px solid ${toutValide?"#27ae60":"#1a3a5c"}`,
                                background:toutValide?"#27ae60":"#1a3a5c",color:"#fff"}}
                              onClick={()=>{
                                if(toutValide){
                                  // Décocher : les jours repassent « à valider », les heures restent modifiables
                                  setSemaines(p=>p.map(s=>{
                                    if(s.id!==semId)return s;
                                    const jours=s.saisies[salId].jours.map(j=>{
                                      if(j.ferie||j.horsContrat)return j;
                                      return{...j,valide:false,presaisie:false};
                                    });
                                    return{...s,saisies:{...s.saisies,[salId]:{...s.saisies[salId],jours}}};
                                  }));
                                  toast_("Validation annulée — modifiez les heures puis validez chaque jour (OK) ou « ✓ tout »");
                                  return;
                                }
                                if(modifie&&!window.confirm("Des heures différentes ont déjà été saisies cette semaine.\nLes remplacer par une semaine normale de 35 h ?"))return;
                                setSemaines(p=>p.map(s=>{
                                  if(s.id!==semId)return s;
                                  const jours=s.saisies[salId].jours.map(j=>{
                                    if(j.ferie||j.horsContrat)return j;
                                    const hRefJ=hRef(sal,j.dateStr);
                                    return{...j,heures:String(hRefJ),valide:true,presaisie:false,absHeures:"",motifAbs:""};
                                  });
                                  // 35h validées → supprimer toutes les absences
                                  return{...s,saisies:{...s.saisies,[salId]:{...s.saisies[salId],jours,absences:[]}}};
                                }));
                              }}>
                              {toutValide?"☑ 35h ✕":"☐ 35h"}
                            </button>
                          );
                        })()}

                        {/* Veh entreprise toute la semaine — propre à chaque salarié */}
                        <label style={{fontSize:10,cursor:"pointer",display:"flex",alignItems:"center",gap:4}}
                          title="Véhicule de l'entreprise toute la semaine (pas d'indemnité de transport)">
                          <input type="checkbox"
                            checked={saisieAct.jours.filter(j=>!j.ferie&&num(j.heures)>0).length>0 &&
                                     saisieAct.jours.filter(j=>!j.ferie&&num(j.heures)>0).every(j=>j.vehEnt)}
                            onChange={e=>{
                              const val=e.target.checked;
                              setSemaines(p=>p.map(s=>{
                                if(s.id!==semId)return s;
                                const jours=s.saisies[salId].jours.map(j=>
                                  (!j.ferie&&num(j.heures)>0)?{...j,vehEnt:val}:j
                                );
                                return{...s,saisies:{...s.saisies,[salId]:{...s.saisies[salId],jours}}};
                              }));
                            }}/>
                          <Camionnette taille={30}/>
                          <span style={{lineHeight:1.1}}>Véhicule<br/>entreprise sem.</span>
                        </label>

                        {/* Motif absence toute la semaine */}
                        <select style={{...CSS.input,fontSize:10,padding:"2px 5px"}}
                          value=""
                          onChange={e=>{
                            if(!e.target.value)return;
                            const motif=e.target.value;
                            setSemaines(p=>p.map(s=>{
                              if(s.id!==semId)return s;
                              const jours=s.saisies[salId].jours.map(j=>{
                                if(j.ferie||j.horsContrat)return j;
                                const hRefJ=hRef(sal,j.dateStr);
                                return{...j,heures:"0",absHeures:String(hRefJ),motifAbs:motif,valide:true};
                              });
                              const totalAbs=jours.filter(j=>!j.ferie&&!j.horsContrat).reduce((acc,j)=>acc+(parseFloat(j.absHeures)||0),0);
                              const absences=[{heures:totalAbs,motif,dateStr:jours[0]?.dateStr,id:Date.now().toString()}];
                              return{...s,saisies:{...s.saisies,[salId]:{...s.saisies[salId],jours,absences}}};
                            }));
                            e.target.value="";
                          }}>
                          <option value="">🏥 Absent sem.</option>
                          {MOTIFS.map(m=><option key={m}>{m}</option>)}
                        </select>
                      </div>
                      {calcSem&&(
                        <div style={CSS.pills}>
                          <Pill l="Total" v={calcSem.total.toFixed(1)+"h"} c="#1a3a5c"/>
                          <Pill l="HS 25%" v={calcSem.hs25.toFixed(1)+"h"} c="#e67e22" dim={!calcSem.hs25}/>
                          <Pill l="HS 50%" v={calcSem.hs50.toFixed(1)+"h"} c="#c0392b" dim={!calcSem.hs50}/>
                          <Pill l="Abs." v={calcSem.absH.toFixed(1)+"h"} c="#8e44ad" dim={!calcSem.absH}/>
                          {!sal.forfait&&sal.coef!=="Cadre"&&(()=>{const np=saisieAct.jours.filter(panierJour).length;
                            return <Pill l="Paniers" v={String(np)} c="#16a085" dim={!np}/>;})()}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Table jours */}
                  <table style={CSS.jtbl}>
                    <thead>
                      <tr>
                        <th style={CSS.jth}>Jour</th>
                        <th style={CSS.jth}>
                          <div style={{display:"flex",alignItems:"center",gap:4,justifyContent:"center"}}>
                            Heures
                            <button style={{fontSize:9,padding:"1px 5px",borderRadius:3,border:"1px solid #27ae60",background:"#f0fff4",color:"#27ae60",cursor:"pointer",fontWeight:700}}
                              title="Valider toutes les heures pré-saisies"
                              onClick={()=>saisieAct.jours.forEach((_,i)=>{ if(!saisieAct.jours[i].valide) validerHeures(semId,salId,i); })}>
                              ✓ tout
                            </button>
                          </div>
                        </th>
                        <th style={CSS.jth}>Chantier</th>
                        <th style={CSS.jth}>Zone</th>
                        <th style={CSS.jth} title="Utilisation du véhicule de l'entreprise (pas d'indemnité de transport)">
                          <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:1}}>
                            <Camionnette taille={34}/>
                            <span style={{fontSize:8,lineHeight:1}}>Véhicule entreprise</span>
                          </div>
                        </th>
                        {!sal.forfait&&sal.coef!=="Cadre"&&(
                          <th style={CSS.jth} title="Panier repas : automatique au-delà de 4 h travaillées. Cliquez pour forcer.">🍽 Panier</th>
                        )}
                        <th style={CSS.jth}>Absence / Motif</th>
                      </tr>
                    </thead>
                    <tbody>
                      {saisieAct.jours.map((j,i)=>{
                        if(j.horsContrat){
                          return(
                            <tr key={i} style={{background:"#f3f3f3"}}>
                              <td style={CSS.jtd}>
                                <div style={{fontWeight:600,fontSize:11,color:"#aaa"}}>{fmtJour(new Date(j.dateStr))}</div>
                              </td>
                              <td colSpan={(!sal.forfait&&sal.coef!=="Cadre")?6:5} style={{...CSS.jtd,fontSize:10,color:"#aaa",fontStyle:"italic"}}>
                                Pas encore embauché{sal.dateEmbauche?` (embauche le ${fmtDateFR(sal.dateEmbauche)})`:""}
                              </td>
                            </tr>
                          );
                        }
                        const hRefJ=hRef(sal,j.dateStr);
                        const estPresaisie = !j.valide && !j.ferie && j.presaisie!==false;
                        const estAbsent    = j.valide && num(j.heures) < hRefJ && !j.ferie && j.chantier!=="CFA";
                        const estFerieNonTravaille = j.ferie && num(j.heures)===0;
                        const bg = estFerieNonTravaille ? "#fffbea"
                                 : j.ferie              ? "#fff8dc"  // férié mais travaillé
                                 : estAbsent            ? "#fdf0ff"
                                 : j.valide             ? "#f0fff4"
                                 : "#f8f9fa";
                        return(
                          <tr key={i} style={{background:bg}}>
                            <td style={CSS.jtd}>
                              <div style={{fontWeight:600,fontSize:11}}>{fmtJour(new Date(j.dateStr))}</div>
                              {j.ferie&&<div style={{fontSize:9,color:"#e67e22"}}>{j.ferie}</div>}
                            </td>
                            <td style={CSS.jtd}>
                              <div style={{display:"flex",gap:4,alignItems:"center"}}>
                                {/* Bouton OK — valide les heures pré-saisies en 1 clic */}
                                {!j.ferie&&(
                                  <button
                                    onClick={()=>validerHeures(semId,salId,i)}
                                    title={j.valide ? "Validé" : `Valider ${hRefJ}h`}
                                    style={{
                                      width:32, height:24, borderRadius:5, cursor:"pointer",
                                      fontSize:10, fontWeight:700,
                                      border: j.valide ? "1.5px solid #27ae60" : "1.5px solid #ccc",
                                      background: j.valide ? "#27ae60" : "#f0f0f0",
                                      color: j.valide ? "#fff" : "#999",
                                      flexShrink:0,
                                    }}>
                                    {j.valide ? "✓" : "OK"}
                                  </button>
                                )}
                                <input type="text" inputMode="decimal"
                                  onFocus={e=>e.target.select()}
                                  onKeyDown={e=>{ if(e.key==="Enter") e.target.blur(); }}
                                  title="Tapez les heures du jour (ex : 7,5) puis Entrée"
                                  style={{
                                    ...CSS.hInput,
                                    color: estPresaisie ? "#bbb" : estAbsent ? "#8e44ad" : "#1a3a5c",
                                    fontWeight: j.valide ? 700 : 400,
                                    background: estPresaisie ? "#efefef" : "#fff",
                                    border: estPresaisie ? "1.5px dashed #ccc"
                                          : j.valide     ? "1.5px solid #27ae60"
                                          : "1.5px solid #d5dde8",
                                  }}
                                  value={j.heures}
                                  onChange={e=>{
                                    // Modifier les heures → invalide ce jour
                                    setSemaines(p=>p.map(s=>{
                                      if(s.id!==semId)return s;
                                      const sa=s.saisies[salId];
                                      const v=e.target.value.replace(",",".").replace(/[^0-9.]/g,"");
                                      const jours=sa.jours.map((jj,ii)=>ii===i?{...jj,heures:v,valide:false,presaisie:false}:jj);
                                      return{...s,saisies:{...s.saisies,[salId]:{...sa,jours}}};
                                    }));
                                  }}
                                  onBlur={()=>validerHeures(semId,salId,i)}
                                />
                                <span style={{fontSize:9,color:"#bbb"}}>/{hRefJ}</span>
                              </div>
                            </td>
                            <td style={CSS.jtd}>
                              <div style={{display:"flex",gap:3,alignItems:"center"}}>
                                <select style={CSS.chSel} value={j.chantier||""}
                                  onChange={e=>{
                                    const v=e.target.value;
                                    // Propager chantier + zone au reste de la semaine
                                    const ch=chantiers.find(c=>c.id===v);
                                    const z=v==="CFA"?null:(ch?ch.zone:j.zone);
                                    setSemaines(p=>p.map(s=>{
                                      if(s.id!==semId)return s;
                                      const jours=s.saisies[salId].jours.map((jj,ii)=>{
                                        if(ii<i||jj.ferie||jj.horsContrat)return jj;
                                        return{...jj,chantier:v,zone:jj.zoneForce||z};
                                      });
                                      return{...s,saisies:{...s.saisies,[salId]:{...s.saisies[salId],jours}}};
                                    }));
                                  }}>
                                  <option value="">— chantier —</option>
                                  <option value="CFA">CFA</option>
                                  {chantiers.filter(c=>!c.archive||c.id===j.chantier).map(c=><option key={c.id} value={c.id}>{c.nom} · Z{c.zone}{c.archive?" (retiré)":""}</option>)}
                                </select>
                                {/* Contrôle saisie texte chantier */}
                                {j.chantier&&j.chantier!=="CFA"&&(
                                  <span style={{fontSize:9,color:"#27ae60",fontWeight:700}}>✓</span>
                                )}
                                {!j.chantier&&j.valide&&num(j.heures)>0&&(
                                  <span style={{fontSize:9,color:"#e67e22"}} title="Chantier non renseigné">⚠</span>
                                )}
                              </div>
                            </td>
                            <td style={{...CSS.jtd,textAlign:"center"}}>
                              {j.chantier&&j.chantier!=="CFA"&&(
                                <div style={{display:"flex",gap:2,alignItems:"center"}}>
                                  <select style={CSS.zSel} value={j.zoneForce||j.zone||""}
                                    onChange={e=>{
                                      const z=+e.target.value;
                                      // Zone forcée : propager au reste de la semaine
                                      setSemaines(p=>p.map(s=>{
                                        if(s.id!==semId)return s;
                                        const jours=s.saisies[salId].jours.map((jj,ii)=>{
                                          if(ii<i||jj.ferie||jj.chantier!==j.chantier)return jj;
                                          return{...jj,zone:z,zoneForce:z};
                                        });
                                        return{...s,saisies:{...s.saisies,[salId]:{...s.saisies[salId],jours}}};
                                      }));
                                    }}>
                                    {ZONES.map(z=><option key={z} value={z}>{z}</option>)}
                                  </select>
                                  {j.zoneForce&&<span style={{fontSize:8,color:"#e67e22"}} title="Zone forcée manuellement">F</span>}
                                </div>
                              )}
                            </td>
                            <td style={{...CSS.jtd,textAlign:"center"}}>
                              {j.chantier&&j.chantier!=="CFA"&&num(j.heures)>0&&(
                                <button onClick={()=>updateJour(semId,salId,i,"vehEnt",!j.vehEnt)}
                                  title={j.vehEnt?"Véhicule de l'entreprise utilisé (pas d'indemnité de transport) — cliquer pour retirer":"Cliquer si le salarié utilise le véhicule de l'entreprise"}
                                  style={{border:`2px solid ${j.vehEnt?"#1a5276":"#dde3ea"}`,background:j.vehEnt?"#eaf2fb":"#fff",
                                    borderRadius:7,padding:"1px 4px",cursor:"pointer",opacity:j.vehEnt?1:.35,display:"inline-flex",alignItems:"center"}}>
                                  <Camionnette taille={36}/>
                                </button>
                              )}
                            </td>
                            {!sal.forfait&&sal.coef!=="Cadre"&&(()=>{
                              const auto=panierAuto(j), actif=panierJour(j), force=j.panierForce;
                              const suivant = !force ? (auto?"non":"oui") : null; // un clic inverse, un 2e clic revient en automatique
                              return(
                                <td style={{...CSS.jtd,textAlign:"center"}}>
                                  <button onClick={()=>updateJour(semId,salId,i,"panierForce",suivant)}
                                    title={force?"Panier forcé à la main — cliquer pour revenir au calcul automatique"
                                                :(auto?"Panier automatique (plus de 4 h) — cliquer pour le retirer":"Pas de panier automatique — cliquer pour en ajouter un")}
                                    style={{minWidth:54,padding:"3px 6px",borderRadius:12,cursor:"pointer",fontSize:10,fontWeight:700,
                                      border:`1.5px solid ${actif?"#16a085":"#ccc"}`,
                                      background:actif?(force?"#16a085":"#e8f8f5"):(force?"#fdecea":"#fff"),
                                      color:actif?(force?"#fff":"#16a085"):(force?"#c0392b":"#aaa")}}>
                                    {actif?"🍽 Oui":"— Non"}{force?" ✋":""}
                                  </button>
                                </td>
                              );
                            })()}
                            <td style={CSS.jtd}>
                              {j.valide&&(j.absHeures||j.ferie)&&(
                                <span style={{fontSize:10,color:"#8e44ad"}}>{j.absHeures}h — {j.motifAbs}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {/* Bas : primes + données mensuelles */}
                  <div style={CSS.formBottom}>
                    <div style={CSS.primeSection}>
                      <div style={CSS.secTitle}>💰 Primes</div>
                      {(saisieAct.primes||[]).map((p,i)=>(
                        <div key={i} style={CSS.primeRow}>
                          <input style={{...CSS.input,width:65}} type="number" placeholder="€" value={p.montant||""}
                            onChange={e=>{const pr=[...(saisieAct.primes||[])];pr[i]={...pr[i],montant:e.target.value};updateSaisie(semId,salId,"primes",pr);}}/>
                          <input style={{...CSS.input,flex:1}} placeholder="Libellé" value={p.libelle||""}
                            onChange={e=>{const pr=[...(saisieAct.primes||[])];pr[i]={...pr[i],libelle:e.target.value};updateSaisie(semId,salId,"primes",pr);}}/>
                          <button style={CSS.btnDel} onClick={()=>updateSaisie(semId,salId,"primes",(saisieAct.primes||[]).filter((_,j)=>j!==i))}>✕</button>
                        </div>
                      ))}
                      <button style={CSS.btnAdd} onClick={()=>updateSaisie(semId,salId,"primes",[...(saisieAct.primes||[]),{montant:"",libelle:""}])}>+ Prime</button>
                    </div>

                    <div style={CSS.mensuelSection}>
                      <div style={CSS.secTitle}>📌 Données mensuelles</div>
                      <div style={CSS.mensuelRow}>
                        <div style={CSS.field}>
                          <label style={CSS.label}>Taux H (€)</label>
                          <input type="number" style={{...CSS.input,width:65}} value={(extras[salId]||{}).tauxH??sal.tauxH??""}
                            onChange={e=>setExtras(p=>({...p,[salId]:{...(p[salId]||{}),tauxH:e.target.value}}))}/>
                        </div>
                        <div style={CSS.field}>
                          <label style={CSS.label}>Acompte (€)</label>
                          <input type="number" style={{...CSS.input,width:65}} value={(extras[salId]||{}).acompte||""}
                            onChange={e=>setExtras(p=>({...p,[salId]:{...(p[salId]||{}),acompte:e.target.value}}))}/>
                        </div>
                        <div style={CSS.field}>
                          <label style={CSS.label}>Saisie arrêt</label>
                          <input type="number" style={{...CSS.input,width:65}} value={(extras[salId]||{}).saisieArr||""}
                            onChange={e=>setExtras(p=>({...p,[salId]:{...(p[salId]||{}),saisieArr:e.target.value}}))}/>
                        </div>
                        {sal.id===7&&(
                          <div style={CSS.field}>
                            <label style={CSS.label}>Frais pro (€)</label>
                            <input type="number" style={{...CSS.input,width:65}} value={(extras[salId]||{}).fraisPro||""}
                              onChange={e=>setExtras(p=>({...p,[salId]:{...(p[salId]||{}),fraisPro:e.target.value}}))}/>
                          </div>
                        )}
                        <div style={{...CSS.field,flex:1}}>
                          <label style={CSS.label}>Observations</label>
                          <input style={{...CSS.input}} value={(extras[salId]||{}).obs||""}
                            onChange={e=>setExtras(p=>({...p,[salId]:{...(p[salId]||{}),obs:e.target.value}}))}/>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Navigation salariés — salarié suivant visible en bas */}
                  <div style={CSS.navSal}>
                    {idxSal>0&&(
                      <button style={CSS.btnSec} onClick={()=>setSalId(salSem[idxSal-1].id)}>
                        ← {salSem[idxSal-1].nom}
                      </button>
                    )}
                    {idxSal>=0&&idxSal<salSem.length-1?(
                      <button style={{...CSS.btnPrimary,display:"flex",alignItems:"center",gap:6}}
                        onClick={()=>setSalId(salSem[idxSal+1].id)}>
                        <span style={{fontSize:10,opacity:.7}}>Suivant →</span>
                        <span style={{fontWeight:700}}>{salSem[idxSal+1].nom}</span>
                      </button>
                    ):<div style={{fontSize:11,color:"#27ae60",fontWeight:700,padding:"5px 10px",background:"#f0fff4",borderRadius:7}}>✓ Tous les salariés saisis</div>}
                  </div>
                </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ══ RÉCAP ══ */}
      {vue==="recap"&&(
        <div style={CSS.body}>
          <div style={CSS.recapBar} className="no-print">
            <div style={CSS.bigTitle}>Récapitulatif — {MOIS[mois-1]} {annee}</div>
            <div style={{display:"flex",gap:8}}>
            <button style={CSS.btnExp}
              onClick={()=>genererExcel(mois,annee,semaines,salaries,chantiers,extras)}>
              📊 Excel « Saisie EV »
            </button>
            <button style={{...CSS.btnExp,background:"#1a3a5c"}}
              onClick={()=>{
                alert("⚠️ Dans la boîte d'impression :\n• Choisir « Paysage »\n• Cocher « Graphiques d'arrière-plan » (ou « Arrière-plans ») pour imprimer en couleur\n• Format A3 si disponible, sinon A4");
                window.print();
              }}>
              🖨️ Imprimer / PDF
            </button>
            </div>
          </div>
          {/* En-tête visible uniquement à l'impression */}
          <div className="print-only" style={{display:"none"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,borderBottom:"2px solid #1a3a5c",paddingBottom:6}}>
              <div style={{fontWeight:700,fontSize:16,color:"#1a3a5c"}}>HUBERT PEINTURE</div>
              <div style={{fontWeight:700,fontSize:14,color:"#1a3a5c"}}>Variables de paie — {MOIS[mois-1]} {annee}</div>
              <div style={{fontSize:11,color:"#888"}}>Édité le {new Date().toLocaleDateString("fr-FR")}</div>
            </div>
          </div>
          {semMois.length===0&&<Vide icone="📊" texte="Aucune semaine saisie pour ce mois"/>}
          {semMois.length>0&&(
            <div style={{overflowX:"auto",flex:1}} id="recap-table" className="print-container">
              <table style={{...CSS.rtbl,borderCollapse:"collapse"}}>
                <thead>
                  <tr>
                    <th colSpan={5} style={{...CSS.rth,background:"#1a3a5c",textAlign:"center",borderRight:"2px solid #fff",fontSize:10}}>SALARIÉ</th>
                    <th colSpan={3} style={{...CSS.rth,background:"#2980b9",textAlign:"center",borderRight:"2px solid #fff",fontSize:10}}>TEMPS DE TRAVAIL</th>
                    <th colSpan={3} style={{...CSS.rth,background:"#8e44ad",textAlign:"center",borderRight:"2px solid #fff",fontSize:10}}>ABSENCES</th>
                    <th colSpan={2} style={{...CSS.rth,background:"#27ae60",textAlign:"center",borderRight:"2px solid #fff",fontSize:10}}>PRIME</th>
                    <th colSpan={1} style={{...CSS.rth,background:"#16a085",textAlign:"center",borderRight:"2px solid #fff",fontSize:10}}>PANIER</th>
                    <th colSpan={10} style={{...CSS.rth,background:"#2471a3",textAlign:"center",borderRight:"2px solid #fff",fontSize:10}}>TRAJET</th>
                    <th colSpan={10} style={{...CSS.rth,background:"#1a5276",textAlign:"center",borderRight:"2px solid #fff",fontSize:10}}>TRANSPORT</th>
                    <th colSpan={3} style={{...CSS.rth,background:"#6c3483",textAlign:"center",fontSize:10}}>DIVERS</th>
                  </tr>
                  <tr>
                    <th style={{...CSS.rth,background:"#2e4a6c",textAlign:"left",minWidth:130,borderRight:"1px solid #3a5a7c"}}>Salarié</th>
                    <th style={{...CSS.rth,background:"#2e4a6c",fontSize:9,borderRight:"1px solid #3a5a7c"}}>Contrat</th>
                    <th style={{...CSS.rth,background:"#2e4a6c",fontSize:9,borderRight:"1px solid #3a5a7c"}}>Coef.</th>
                    <th style={{...CSS.rth,background:"#2e4a6c",fontSize:9,borderRight:"1px solid #3a5a7c"}}>Taux H</th>
                    <th style={{...CSS.rth,background:"#2e4a6c",fontSize:9,borderRight:"2px solid #fff"}}>Abt.</th>
                    <th style={{...CSS.rth,background:"#3498db",borderRight:"1px solid #5dade2"}}>H mois</th>
                    <th style={{...CSS.rth,background:"#e67e22",borderRight:"1px solid #f0a030"}}>HS 25%</th>
                    <th style={{...CSS.rth,background:"#c0392b",borderRight:"2px solid #fff"}}>HS 50%</th>
                    <th style={{...CSS.rth,background:"#9b59b6",borderRight:"1px solid #a569bd"}}>Heures</th>
                    <th style={{...CSS.rth,background:"#9b59b6",borderRight:"1px solid #a569bd",minWidth:100}}>Motif</th>
                    <th style={{...CSS.rth,background:"#9b59b6",minWidth:130,borderRight:"2px solid #fff"}}>Dates</th>
                    <th style={{...CSS.rth,background:"#27ae60",borderRight:"1px solid #2ecc71"}}>Montant</th>
                    <th style={{...CSS.rth,background:"#27ae60",borderRight:"2px solid #fff",minWidth:160}}>Libellé</th>
                    <th style={{...CSS.rth,background:"#16a085",borderRight:"2px solid #fff"}}>Paniers</th>
                    {ZONES.map(z=><th key={`tj${z}`} style={{...CSS.rth,background:"#2980b9",fontSize:8,borderRight:"1px solid #5dade2",minWidth:22,maxWidth:28}} className="zone-col">Z{z}</th>)}
                    {ZONES.map((z,i)=><th key={`tr${z}`} style={{...CSS.rth,background:"#1a5276",fontSize:8,borderRight:i===9?"2px solid #fff":"1px solid #2471a3",minWidth:22,maxWidth:28}} className="zone-col">Z{z}</th>)}
                    <th style={{...CSS.rth,background:"#6c3483",borderRight:"1px solid #7d3c98"}}>Acompte</th>
                    <th style={{...CSS.rth,background:"#6c3483",borderRight:"1px solid #7d3c98"}}>Saisie</th>
                    <th style={{...CSS.rth,background:"#6c3483",minWidth:140}}>Observations</th>
                  </tr>
                </thead>
                <tbody>
                  {salMois.map((s,i)=>{
                    const c=calcMois(semMois,s.id,mois,annee,salaries);
                    const ex=extras[s.id]||{};
                    const tauxH=(ex.tauxH!==undefined&&ex.tauxH!=='')?ex.tauxH:s.tauxH;
                    const obs=[ex.fraisPro&&`Rembt frais pro ${ex.fraisPro}€`,ex.obs].filter(Boolean).join(" | ");
                    const rowBg = i%2===0?"#f0f4f8":"#ffffff";
                    const absColor = c.absEntries.length>0?"#8e44ad":"#ccc";
                    return(
                      <tr key={s.id} style={{background:rowBg,borderBottom:"2px solid #c0c8d8"}}>
                        <td style={{padding:"6px 10px",fontWeight:700,fontSize:11,borderRight:"1px solid #d0d8e8",color:"#1a3a5c"}}>{s.nom}</td>
                        <td style={{...CSS.rtd,fontSize:9,borderRight:"1px solid #d0d8e8",color:"#555"}}>{s.contrat}</td>
                        <td style={{...CSS.rtd,fontSize:10,borderRight:"1px solid #d0d8e8",fontWeight:600}}>{s.coef}</td>
                        <td style={{...CSS.rtd,fontSize:10,borderRight:"1px solid #d0d8e8"}}>{tauxH||"—"}</td>
                        <td style={{...CSS.rtd,fontSize:10,fontWeight:700,borderRight:"2px solid #aaa",color:s.abattement?"#27ae60":"#ccc"}}>{s.abattement?"OUI":"NON"}</td>
                        <td style={{...CSS.rtd,fontWeight:700,borderRight:"1px solid #d0d8e8",color:"#1a3a5c"}}>{c.H}</td>
                        <td style={{...CSS.rtd,fontWeight:c.hs25>0?700:400,borderRight:"1px solid #d0d8e8",color:c.hs25>0?"#e67e22":"#ccc"}}>{c.hs25>0?c.hs25:"—"}</td>
                        <td style={{...CSS.rtd,fontWeight:c.hs50>0?700:400,borderRight:"2px solid #aaa",color:c.hs50>0?"#c0392b":"#ccc"}}>{c.hs50>0?c.hs50:"—"}</td>
                        {/* ABSENCES : une ligne par entrée dans chaque cellule */}
                        <td style={{...CSS.rtd,fontSize:9,borderRight:"1px solid #d0d8e8",color:absColor,fontWeight:600,verticalAlign:"top"}}>
                          {c.absEntries.length>0 ? c.absEntries.map((e,k)=><div key={k} style={{padding:"1px 0"}}>{e.heures}h</div>) : "—"}
                        </td>
                        <td style={{...CSS.rtd,fontSize:9,borderRight:"1px solid #d0d8e8",color:absColor,textAlign:"left",verticalAlign:"top"}}>
                          {c.absEntries.length>0 ? c.absEntries.map((e,k)=><div key={k} style={{padding:"1px 0"}}>{e.motif}</div>) : "—"}
                        </td>
                        <td style={{...CSS.rtd,fontSize:9,borderRight:"2px solid #aaa",color:absColor,verticalAlign:"top"}}>
                          {c.absEntries.length>0 ? c.absEntries.map((e,k)=><div key={k} style={{padding:"1px 0"}}>{fmtAbs(e).dates}</div>) : "—"}
                        </td>
                        <td style={{...CSS.rtd,fontSize:10,borderRight:"1px solid #d0d8e8",color:"#27ae60",fontWeight:600,verticalAlign:"top"}}>
                          {c.primes.length>0 ? c.primes.map((p,k)=><div key={k}>{p.montant?`${p.montant}€`:"—"}</div>) : "—"}
                        </td>
                        <td style={{...CSS.rtd,fontSize:9,borderRight:"2px solid #aaa",color:"#27ae60",textAlign:"left",minWidth:160}}>
                          {c.primes.length>0 ? c.primes.map((p,k)=><div key={k}>{p.libelle||"—"}</div>) : "—"}
                        </td>
                        <td style={{...CSS.rtd,fontWeight:600,borderRight:"2px solid #aaa",color:"#16a085"}}>{c.isForfait?"—":c.paniers||"—"}</td>
                        {ZONES.map(z=><td key={`tj${z}`} style={{...CSS.rtd,fontSize:9,padding:"4px 2px",borderRight:"1px solid #d0d8e8",color:c.trajet[z]>0?"#2980b9":"#ddd",fontWeight:c.trajet[z]>0?700:400,background:c.trajet[z]>0?"#eaf4fb":rowBg,maxWidth:28}} className="zone-col">{c.trajet[z]||""}</td>)}
                        {ZONES.map((z,zi)=><td key={`tr${z}`} style={{...CSS.rtd,fontSize:9,padding:"4px 2px",borderRight:zi===9?"2px solid #aaa":"1px solid #d0d8e8",color:c.transport[z]>0?"#1a5276":"#ddd",fontWeight:c.transport[z]>0?700:400,background:c.transport[z]>0?"#d6eaf8":rowBg,maxWidth:28}} className="zone-col">{c.transport[z]||""}</td>)}
                        <td style={{...CSS.rtd,borderRight:"1px solid #d0d8e8"}}>{ex.acompte||"—"}</td>
                        <td style={{...CSS.rtd,borderRight:"1px solid #d0d8e8"}}>{ex.saisieArr||"—"}</td>
                        <td style={{...CSS.rtd,fontSize:10,textAlign:"left",minWidth:140}}>{obs||"—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ══ CHANTIERS ══ */}
      {vue==="chantiers"&&(()=>{
        const q=chFiltre.trim().toLowerCase();
        const actifs=chantiers.filter(c=>!c.archive);
        const archives=chantiers.filter(c=>c.archive);
        const liste=(voirArchives?archives:actifs).filter(c=>!q||c.nom.toLowerCase().includes(q)||(c.ville||"").toLowerCase().includes(q));
        const kmApercu=String(newCh.km).trim()!==""?num(newCh.km):null;
        return(
        <div style={{...CSS.body,overflowY:"auto"}}>
          <div style={CSS.card}>
            <div style={CSS.cardTitle}>Ajouter un chantier</div>
            <div style={CSS.row}>
              <F label="Nom / Client *" value={newCh.nom} onChange={v=>setNewCh(p=>({...p,nom:v}))} placeholder="ex: M. Dupont"/>
              <F label="Ville" value={newCh.ville} onChange={v=>setNewCh(p=>({...p,ville:v}))} placeholder="ex: Rouen"/>
              <div style={{display:"flex",flexDirection:"column",gap:4}}>
                <label style={{fontSize:11,fontWeight:600,color:"#666"}}>Distance vol d'oiseau (km)</label>
                <input inputMode="decimal" placeholder="si connue" value={newCh.km}
                  style={{padding:"8px 10px",borderRadius:7,border:"1.5px solid #d5dde8",fontSize:14,outline:"none",width:140}}
                  onChange={e=>setNewCh(p=>({...p,km:e.target.value}))}/>
              </div>
              <div style={{display:"flex",flexDirection:"column",gap:4}}>
                <label style={{fontSize:11,fontWeight:600,color:"#666"}}>Zone</label>
                <select value={newCh.zone} onChange={e=>setNewCh(p=>({...p,zone:e.target.value}))}
                  style={{padding:"8px 10px",borderRadius:7,border:"1.5px solid #d5dde8",fontSize:14,outline:"none"}}>
                  <option value="">si connue</option>
                  {ZONES.map(z=><option key={z} value={z}>Zone {z} ({zoneLabel(z)})</option>)}
                </select>
              </div>
              <button style={{...CSS.btnPrimary,padding:"9px 14px",fontSize:12}} onClick={ajouterChantier} disabled={geoLoading}>
                {geoLoading?"⏳ Calcul…":"📍 Ajouter"}
              </button>
            </div>
            <div style={{fontSize:11,color:"#888",marginTop:8,lineHeight:1.5}}>
              Remplissez <b>au moins un</b> des trois : la ville (distance calculée depuis le dépôt), la distance à vol d'oiseau, ou la zone.
              La zone saisie est prioritaire, puis la distance.
              {kmApercu!==null&&!newCh.zone&&<span style={{color:"#1a5276",fontWeight:700}}> → {kmApercu} km = zone {zoneFromKm(kmApercu)}</span>}
            </div>
          </div>

          <div style={CSS.card}>
            <div style={{...CSS.cardTitle,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:6}}>
              <span>🗺️ Carte des zones depuis le dépôt</span>
              <span style={{fontSize:10,fontWeight:400,color:"#888"}}>Cliquez sur la carte pour voir distance et zone · glissez un point de chantier pour le positionner précisément</span>
            </div>
            <CarteZones depot={depot} chantiers={actifs}
              onDepot={pos=>{setConfig(p=>({...p,depot:{lat:pos.lat,lng:pos.lng,regle:true}}));toast_("Position du dépôt enregistrée");}}
              onTrouverDepot={async()=>{
                try{
                  const g=await geocoder(DEPOT_ADRESSE);
                  if(!g){toast_("Adresse du dépôt introuvable — placez-le à la main",false);return null;}
                  return g;
                }catch(e){toast_("Recherche impossible (pas de connexion ?)",false);return null;}
              }}
              depotRegle={!!config.depot?.regle}
              onRecalculer={recalculerZones}
              placeCh={chantiers.find(c=>c.id===placeChId)||null}
              onAnnulerPlace={()=>setPlaceChId(null)}
              onPositionChantier={positionnerChantier}
              focus={focusCarte} version={carteVersion}/>
          </div>

          <div style={{padding:"10px 16px",background:"#e8f4fd",borderRadius:8,fontSize:13,color:"#1a5276"}}>
            ℹ️ Le chantier <b>CFA</b> est intégré par défaut — pas de trajet, transport ni panier.
          </div>

          <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",margin:"4px 0"}}>
            <input placeholder="🔍 Rechercher un chantier ou une ville…" value={chFiltre} onChange={e=>setChFiltre(e.target.value)}
              style={{padding:"8px 10px",borderRadius:7,border:"1.5px solid #d5dde8",fontSize:13,outline:"none",flex:"1 1 220px",maxWidth:360}}/>
            <button style={{...CSS.btnPrimary,background:voirArchives?"#7f8c8d":"#fff",color:voirArchives?"#fff":"#1a3a5c",border:"1.5px solid #1a3a5c"}}
              onClick={()=>setVoirArchives(v=>!v)}>
              {voirArchives?`← Chantiers actifs (${actifs.length})`:`🗄 Chantiers retirés (${archives.length})`}
            </button>
          </div>

          {liste.length===0&&<Vide icone="🏗️" texte={q?"Aucun chantier trouvé":voirArchives?"Aucun chantier retiré":"Aucun chantier enregistré"}/>}
          <div style={{...CSS.chGrid,overflowY:"visible",flex:"none"}}>
            {liste.map(c=>(
              <div key={c.id} style={{...CSS.chCard,...(c.archive?{opacity:.75,background:"#f7f7f7"}:{})}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:4}}>
                  <div style={{fontWeight:700,fontSize:13,color:"#1a3a5c",flex:1,marginRight:6}}>{c.nom}</div>
                  <div style={{...CSS.zoneBadge,background:zoneColor(c.zone)}}>Z{c.zone}</div>
                </div>
                {c.ville&&<div style={{fontSize:11,color:"#888"}}>{c.ville}</div>}
                {c.km!==null&&c.km!==undefined&&(
                  <div style={{fontSize:11,color:"#3498db",marginTop:2}}>📏 {c.km} km à vol d'oiseau{c.kmManuel?" (saisie)":""}</div>
                )}
                {c.adresseGeo&&(
                  <div style={{fontSize:9,color:"#bbb",marginTop:2,fontStyle:"italic"}} title={c.adresseGeo}>
                    📍 {c.adresseGeo.split(",").slice(0,2).join(",")}
                  </div>
                )}
                {!c.archive&&(
                  <div style={{display:"flex",gap:6,marginTop:8,flexWrap:"wrap"}}>
                    {c.lat&&c.lng
                      ? <button style={{...CSS.btnDelSm,borderColor:"#2980b9",color:"#2980b9"}}
                          onClick={()=>{setFocusCarte({lat:c.lat,lng:c.lng,t:Date.now()});document.getElementById("carte-zones")?.scrollIntoView({behavior:"smooth",block:"center"});}}>
                          🔍 Voir / déplacer sur la carte</button>
                      : <button style={{...CSS.btnDelSm,borderColor:"#e67e22",color:"#e67e22"}}
                          onClick={()=>{setPlaceChId(c.id);document.getElementById("carte-zones")?.scrollIntoView({behavior:"smooth",block:"center"});}}>
                          📍 Placer sur la carte</button>}
                  </div>
                )}
                {!c.archive&&(
                  <div style={{display:"flex",alignItems:"center",gap:6,marginTop:8}}>
                    <label style={{fontSize:10,color:"#666"}}>Corriger zone :</label>
                    <select style={{...CSS.input,width:55,fontSize:11,padding:"2px 4px"}}
                      value={c.zone}
                      onChange={e=>setChantiers(p=>p.map(x=>x.id===c.id?{...x,zone:+e.target.value,zoneCorrigee:true}:x))}>
                      {ZONES.map(z=><option key={z} value={z}>{z}</option>)}
                    </select>
                    {c.zoneCorrigee&&<span style={{fontSize:9,color:"#e67e22",fontWeight:700}}>modifiée</span>}
                  </div>
                )}
                <div style={{display:"flex",gap:6,marginTop:8,flexWrap:"wrap"}}>
                  {!c.archive&&<button style={CSS.btnDelSm} onClick={()=>archiverChantier(c)}>🗄 Retirer de la liste</button>}
                  {c.archive&&<button style={{...CSS.btnDelSm,borderColor:"#27ae60",color:"#27ae60"}} onClick={()=>restaurerChantier(c)}>↩ Remettre</button>}
                  {c.archive&&<button style={CSS.btnDelSm} onClick={()=>supprimerDefinitif(c)}>🗑 Supprimer définitivement</button>}
                </div>
              </div>
            ))}
          </div>
        </div>
        );
      })()}

      {/* ══ SALARIÉS ══ */}
      {vue==="salaries"&&(
        <div style={CSS.body}>
          <div style={CSS.card}>
            <div style={CSS.cardTitle}>Gestion des salariés</div>
            <table style={CSS.rtbl}>
              <thead><tr>
                <th style={{...CSS.rth,textAlign:"left"}}>Nom</th>
                <th style={CSS.rth}>Contrat</th>
                <th style={CSS.rth}>Coef.</th>
                <th style={CSS.rth}>Embauche</th>
                <th style={CSS.rth}>Taux H</th>
                <th style={CSS.rth}>H mensuel</th>
                <th style={CSS.rth}>Abatt.</th>
                <th style={CSS.rth}>Action</th>
              </tr></thead>
              <tbody>
                {salaries.map((s,i)=>(
                  <tr key={s.id} style={i%2===0?{background:"#f8fafc"}:{}}>
                    <td style={{padding:"8px 14px",fontWeight:600}}>{s.nom}</td>
                    <td style={CSS.rtd}>{s.contrat}</td>
                    <td style={CSS.rtd}>{s.coef}</td>
                    <td style={CSS.rtd}>
                      <input type="date" style={{...CSS.input,width:125}} value={s.dateEmbauche||""}
                        title="Le salarié est ajouté à toutes les semaines à partir de cette date"
                        onChange={e=>{
                          const maj={...s,dateEmbauche:e.target.value||undefined};
                          setSalaries(p=>p.map(x=>x.id===s.id?maj:x));
                          rattacherSalarie(maj);
                        }}/>
                    </td>
                    <td style={CSS.rtd}>
                      <input type="number" style={{...CSS.input,width:80}} value={s.tauxH||""}
                        onChange={e=>setSalaries(p=>p.map(x=>x.id===s.id?{...x,tauxH:parseFloat(e.target.value)||null}:x))}/>
                    </td>
                    <td style={CSS.rtd}>
                      <input type="number" style={{...CSS.input,width:65}} value={s.hMensuel||151.67}
                        onChange={e=>setSalaries(p=>p.map(x=>x.id===s.id?{...x,hMensuel:parseFloat(e.target.value)||151.67}:x))}/>
                    </td>
                    <td style={{...CSS.rtd,textAlign:"center"}}>
                      <input type="checkbox" checked={s.abattement||false}
                        onChange={e=>setSalaries(p=>p.map(x=>x.id===s.id?{...x,abattement:e.target.checked}:x))}/>
                    </td>
                    <td style={{...CSS.rtd,textAlign:"center"}}>
                      <button style={CSS.btnDelSm} onClick={()=>{if(window.confirm(`Supprimer ${s.nom} ?`))setSalaries(p=>p.filter(x=>x.id!==s.id));}}>✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{marginTop:14}}>
              <div style={CSS.secTitle}>Ajouter un salarié</div>
              <AjoutSalarié onAdd={s=>{
                const nouveau={...s,id:Date.now(),hMensuel:151.67};
                setSalaries(p=>[...p,nouveau]);
                rattacherSalarie(nouveau);
                toast_(`${nouveau.nom} ajouté à partir du ${fmtDateFR(nouveau.dateEmbauche)} ✓`);
              }} />
            </div>
          </div>
        </div>
      )}

      {/* Modal absence */}
      {modalAbs&&(
        <ModalAbsence
          {...modalAbs}
          onConfirm={(absH,motif)=>{
            updateJour(modalAbs.semId,modalAbs.salId,modalAbs.jourIdx,"absHeures",String(absH));
            updateJour(modalAbs.semId,modalAbs.salId,modalAbs.jourIdx,"motifAbs",motif);
            // Ajouter à la liste des absences de la saisie
            const sem=semaines.find(s=>s.id===modalAbs.semId);
            const saisie=sem?.saisies[modalAbs.salId];
            const newAbs=[...(saisie?.absences||[]),{
              heures:absH, motif, dateStr:modalAbs.dateStr,
              id:Date.now().toString()
            }];
            updateSaisie(modalAbs.semId,modalAbs.salId,"absences",newAbs);
            updateJour(modalAbs.semId,modalAbs.salId,modalAbs.jourIdx,"valide",true);
            setModalAbs(null);
          }}
          onCancel={()=>setModalAbs(null)}
        />
      )}
    </div>
  );
}

// ─── Sous-composants ──────────────────────────────────────────────────────────
// ─── Carte des zones (Leaflet + OpenStreetMap, chargés à la demande) ─────────
function chargerLeaflet(){
  if(window.L) return Promise.resolve(window.L);
  if(window.__leafletP) return window.__leafletP;
  window.__leafletP=new Promise((ok,ko)=>{
    const css=document.createElement("link");css.rel="stylesheet";
    css.href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";document.head.appendChild(css);
    const js=document.createElement("script");js.src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    js.onload=()=>ok(window.L);
    js.onerror=()=>{window.__leafletP=null;ko(new Error("leaflet"));};
    document.head.appendChild(js);
  });
  return window.__leafletP;
}
function CarteZones({depot,chantiers,onDepot,onTrouverDepot,depotRegle,onRecalculer,placeCh,onAnnulerPlace,onPositionChantier,focus,version}){
  const box=useRef(null), mapRef=useRef(null), grpRef=useRef(null);
  const depotRef=useRef(depot), modeRef=useRef(false), placeRef=useRef(null), posChRef=useRef(onPositionChantier);
  const [erreur,setErreur]=useState(false);
  const [modeDepot,setModeDepot]=useState(false);
  const [pret,setPret]=useState(false);
  depotRef.current=depot; modeRef.current=modeDepot; placeRef.current=placeCh; posChRef.current=onPositionChantier;

  useEffect(()=>{
    let annule=false;
    chargerLeaflet().then(L=>{
      if(annule||!box.current||mapRef.current)return;
      const m=L.map(box.current).setView([depot.lat,depot.lng],9);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(m);
      grpRef.current=L.layerGroup().addTo(m);
      m.on("click",e=>{
        const pos={lat:e.latlng.lat,lng:e.latlng.lng};
        if(modeRef.current){ onDepot(pos); setModeDepot(false); return; }
        if(placeRef.current){ posChRef.current(placeRef.current.id,pos); return; }
        const km=distKm(depotRef.current,pos), z=zoneFromKm(km);
        L.popup().setLatLng(e.latlng)
          .setContent(`<b>${km.toFixed(1)} km</b> à vol d'oiseau du dépôt<br><span style="color:${zoneColor(z)};font-weight:700">Zone ${z}</span> (${zoneLabel(z)})`)
          .openOn(m);
      });
      mapRef.current=m; setPret(true);
    }).catch(()=>{ if(!annule) setErreur(true); });
    return ()=>{ annule=true; if(mapRef.current){ mapRef.current.remove(); mapRef.current=null; } };
  },[]);

  // Dessin : cercles, étiquettes, dépôt, chantiers
  useEffect(()=>{
    const L=window.L, m=mapRef.current, g=grpRef.current;
    if(!pret||!L||!m||!g)return;
    g.clearLayers();
    const c=[depot.lat,depot.lng];
    [...ZONE_MAX_KM].reverse().forEach(km=>{
      const z=ZONE_MAX_KM.indexOf(km)+1;
      L.circle(c,{radius:km*1000,color:zoneColor(z),weight:2,opacity:.9,fillColor:zoneColor(z),fillOpacity:.05,interactive:false}).addTo(g);
      L.marker([depot.lat+km/111.32,depot.lng],{interactive:false,icon:L.divIcon({className:"",iconSize:[60,16],iconAnchor:[30,8],
        html:`<div style="background:#fff;border:1.5px solid ${zoneColor(z)};border-radius:8px;font:700 10px sans-serif;color:#333;text-align:center;white-space:nowrap">${km} km</div>`})}).addTo(g);
    });
    // Numéro de zone au milieu de chaque anneau (côté est)
    ZONES.forEach(z=>{
      const min=z===1?0:ZONE_MAX_KM[z-2], max=ZONE_MAX_KM[z-1]||min+15;
      const mid=(min+max)/2, dLng=mid/(111.32*Math.cos(depot.lat*Math.PI/180));
      L.marker([depot.lat,depot.lng+dLng],{interactive:false,icon:L.divIcon({className:"",iconSize:[30,18],iconAnchor:[15,9],
        html:`<div style="background:${zoneColor(z)};color:#fff;border-radius:9px;font:800 10px sans-serif;text-align:center;line-height:18px">Z${z}</div>`})}).addTo(g);
    });
    // Chantiers positionnés
    chantiers.filter(ch=>ch.lat&&ch.lng).forEach(ch=>{
      const mk=L.marker([ch.lat,ch.lng],{draggable:true,icon:L.divIcon({className:"",iconSize:[18,18],iconAnchor:[9,9],
        html:`<div style="width:14px;height:14px;border-radius:50%;background:${zoneColor(ch.zone)};border:2.5px solid #1a3a5c;box-shadow:0 1px 3px rgba(0,0,0,.4);cursor:move"></div>`})})
        .bindTooltip(`<b>${ch.nom}</b> — Zone ${ch.zone}${ch.km!=null?` · ${ch.km} km`:""}<br><i>glissez pour le positionner précisément</i>`).addTo(g);
      mk.on("dragend",e=>{const p=e.target.getLatLng();posChRef.current(ch.id,{lat:p.lat,lng:p.lng});});
    });
    // Dépôt (déplaçable)
    const dm=L.marker(c,{draggable:true,zIndexOffset:1000,icon:L.divIcon({className:"",iconSize:[30,30],iconAnchor:[15,28],
      html:`<div style="font-size:24px;line-height:28px;text-align:center;filter:drop-shadow(0 1px 2px rgba(0,0,0,.5))">🏠</div>`})})
      .bindTooltip("Dépôt HUBERT — 1 allée de la Batellerie<br><i>glissez-le pour corriger sa position</i>").addTo(g);
    dm.on("dragend",e=>{const p=e.target.getLatLng();onDepot({lat:p.lat,lng:p.lng});});
  },[pret,depot.lat,depot.lng,chantiers,version]);

  // Centrer sur un chantier demandé
  useEffect(()=>{
    if(pret&&focus&&mapRef.current) mapRef.current.setView([focus.lat,focus.lng],16);
  },[pret,focus]);

  const btn={padding:"6px 10px",borderRadius:6,border:"1.5px solid #1a3a5c",background:"#fff",color:"#1a3a5c",fontWeight:700,fontSize:11,cursor:"pointer"};
  return(
    <div>
      {!depotRegle&&(
        <div style={{background:"#fff7e6",border:"1px solid #f5b041",borderRadius:7,padding:"7px 10px",fontSize:11,color:"#7e5109",marginBottom:6}}>
          ⚠ La position exacte du dépôt n'est pas encore confirmée. Vérifiez la maison 🏠 sur la carte : glissez-la sur le 1 allée de la Batellerie,
          ou utilisez « Trouver l'adresse du dépôt ».
        </div>
      )}
      {placeCh&&(
        <div style={{background:"#e67e22",color:"#fff",borderRadius:7,padding:"8px 12px",fontSize:12,fontWeight:700,marginBottom:6,display:"flex",alignItems:"center",gap:10}}>
          👆 Cliquez sur la carte à l'emplacement du chantier « {placeCh.nom} » (zoomez d'abord pour être précis)
          <button style={{...btn,padding:"3px 8px"}} onClick={onAnnulerPlace}>Annuler</button>
        </div>
      )}
      <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:6}}>
        <button style={btn} onClick={async()=>{
          const g=await onTrouverDepot(); if(!g)return;
          if(window.confirm(`Adresse trouvée :\n${g.adresseGeo}\n\nPlacer le dépôt à cet endroit ?`)){
            onDepot(g); if(mapRef.current) mapRef.current.setView([g.lat,g.lng],15);
          }}}>🔎 Trouver l'adresse du dépôt</button>
        <button style={{...btn,...(modeDepot?{background:"#e67e22",borderColor:"#e67e22",color:"#fff"}:{})}}
          onClick={()=>setModeDepot(v=>!v)}>{modeDepot?"👆 Cliquez sur la carte pour placer le dépôt…":"🏠 Placer le dépôt à la main"}</button>
        <button style={btn} onClick={()=>mapRef.current&&mapRef.current.setView([depot.lat,depot.lng],16)}>🔍 Zoomer sur le dépôt</button>
        <button style={btn} onClick={()=>mapRef.current&&mapRef.current.setView([depot.lat,depot.lng],8)}>🗺 Voir toutes les zones</button>
        <button style={btn} onClick={onRecalculer}>🔄 Recalculer les zones des chantiers</button>
      </div>
      {erreur
        ? <div style={{padding:20,textAlign:"center",color:"#c0392b",background:"#fdecea",borderRadius:8,fontSize:12}}>Carte indisponible (pas de connexion Internet ?)</div>
        : <div id="carte-zones" ref={box} style={{height:460,borderRadius:8,overflow:"hidden",border:"1px solid #d5dde8",cursor:(modeDepot||placeCh)?"crosshair":"grab"}}/>}
      <div style={{display:"flex",gap:4,flexWrap:"wrap",marginTop:6}}>
        {ZONES.map(z=>(
          <span key={z} style={{fontSize:10,padding:"2px 7px",borderRadius:10,background:zoneColor(z),color:"#fff",fontWeight:700}}>
            Z{z} : {zoneLabel(z)}
          </span>
        ))}
      </div>
      <div style={{fontSize:9,color:"#aaa",marginTop:4}}>Dépôt : {depot.lat.toFixed(5)}, {depot.lng.toFixed(5)}</div>
    </div>
  );
}

// Camionnette utilitaire de l'entreprise (vue de côté, aux couleurs HUBERT)
function Camionnette({taille=36}){
  return(
    <svg width={taille} height={taille*0.6} viewBox="0 0 60 36" aria-label="Véhicule de l'entreprise" style={{display:"block"}}>
      {/* caisse */}
      <path d="M3 8 Q3 5 6 5 H38 V28 H3 Z" fill="#ffffff" stroke="#1a3a5c" strokeWidth="1.6"/>
      {/* cabine */}
      <path d="M38 9 H47 Q50 9 52 12 L57 19 Q58 20.5 58 22 V28 H38 Z" fill="#ffffff" stroke="#1a3a5c" strokeWidth="1.6"/>
      {/* vitre */}
      <path d="M41 12 H47 Q48.5 12 49.5 13.5 L53 19 H41 Z" fill="#aed6f1" stroke="#1a3a5c" strokeWidth="1"/>
      {/* bande et logo */}
      <rect x="4" y="16" width="33.5" height="6" fill="#1a5276"/>
      <text x="20.5" y="13.3" textAnchor="middle" fontFamily="Arial,sans-serif" fontWeight="900" fontSize="7.2" fill="#1a3a5c">HUBERT</text>
      <rect x="38.6" y="16" width="19" height="2.2" fill="#1a5276"/>
      {/* phare + poignée */}
      <rect x="55.5" y="22.5" width="2.5" height="2" rx="0.6" fill="#f4d03f"/>
      <rect x="43" y="20" width="3.5" height="1" rx="0.5" fill="#1a3a5c"/>
      {/* roues */}
      <circle cx="13" cy="28.5" r="5" fill="#2c3e50"/><circle cx="13" cy="28.5" r="2" fill="#bdc3c7"/>
      <circle cx="48" cy="28.5" r="5" fill="#2c3e50"/><circle cx="48" cy="28.5" r="2" fill="#bdc3c7"/>
    </svg>
  );
}

function Pill({l,v,c,dim}){
  return(
    <div style={{border:`2px solid ${c}`,borderRadius:6,padding:"2px 8px",textAlign:"center",opacity:dim?0.3:1}}>
      <div style={{fontWeight:800,fontSize:13,color:c}}>{v}</div>
      <div style={{fontSize:9,color:"#999"}}>{l}</div>
    </div>
  );
}
function Vide({icone,texte}){
  return <div style={{textAlign:"center",padding:"60px 20px",color:"#bbb"}}><div style={{fontSize:48,marginBottom:12}}>{icone}</div>{texte}</div>;
}
function F({label,value,onChange,type="text",placeholder=""}){
  return(
    <div style={{display:"flex",flexDirection:"column",gap:4}}>
      <label style={{fontSize:11,fontWeight:600,color:"#666"}}>{label}</label>
      <input type={type} placeholder={placeholder}
        style={{padding:"8px 10px",borderRadius:7,border:"1.5px solid #d5dde8",fontSize:14,outline:"none"}}
        value={value||""} onChange={e=>onChange(e.target.value)}/>
    </div>
  );
}
function ModalAbsence({manquant,dateStr,onConfirm,onCancel}){
  const [absH,setAbsH]=useState(String(manquant));
  const [motif,setMotif]=useState("");
  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:1000}}>
      <div style={{background:"#fff",borderRadius:14,padding:28,width:400,boxShadow:"0 8px 32px rgba(0,0,0,.2)"}}>
        <div style={{fontWeight:700,fontSize:16,color:"#1a3a5c",marginBottom:8}}>⚠️ Absence détectée</div>
        <div style={{fontSize:13,color:"#666",marginBottom:16}}>
          Le {fmtDateFR(dateStr)} — il manque <b>{manquant}h</b> par rapport à la référence.
        </div>
        <F label="Heures d'absence" value={absH} type="number" onChange={setAbsH}/>
        <div style={{marginTop:12}}>
          <label style={{fontSize:11,fontWeight:600,color:"#666"}}>Motif *</label>
          <select style={{width:"100%",padding:"8px 10px",borderRadius:7,border:"1.5px solid #d5dde8",fontSize:14,marginTop:4}}
            value={motif} onChange={e=>setMotif(e.target.value)}>
            <option value="">— Choisir un motif —</option>
            {MOTIFS.map(m=><option key={m}>{m}</option>)}
          </select>
        </div>
        <div style={{display:"flex",gap:10,marginTop:20,justifyContent:"flex-end"}}>
          <button style={{padding:"8px 18px",borderRadius:7,border:"1px solid #ccc",background:"#fff",cursor:"pointer"}} onClick={onCancel}>Annuler</button>
          <button style={{padding:"8px 18px",borderRadius:7,border:"none",background:"#1a3a5c",color:"#fff",fontWeight:600,cursor:"pointer"}}
            disabled={!motif||!absH}
            onClick={()=>onConfirm(parseFloat(absH),motif)}>Confirmer</button>
        </div>
      </div>
    </div>
  );
}
function AjoutSalarié({onAdd}){
  const [s,setS]=useState({nom:"",contrat:"CDI",coef:"",tauxH:"",abattement:false,dateEmbauche:""});
  return(
    <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"flex-end"}}>
      <F label="Nom *" value={s.nom} onChange={v=>setS(p=>({...p,nom:v}))} placeholder="NOM Prénom"/>
      <F label="Date d'embauche *" value={s.dateEmbauche} type="date" onChange={v=>setS(p=>({...p,dateEmbauche:v}))}/>
      <F label="Contrat" value={s.contrat} onChange={v=>setS(p=>({...p,contrat:v}))}/>
      <F label="Coef." value={s.coef} onChange={v=>setS(p=>({...p,coef:v}))}/>
      <F label="Taux H" value={s.tauxH} type="number" onChange={v=>setS(p=>({...p,tauxH:v}))}/>
      <div style={{display:"flex",flexDirection:"column",gap:4}}>
        <label style={{fontSize:11,fontWeight:600,color:"#666"}}>Abattement</label>
        <input type="checkbox" checked={s.abattement} onChange={e=>setS(p=>({...p,abattement:e.target.checked}))}/>
      </div>
      <button style={{padding:"8px 16px",borderRadius:7,background:(!s.nom||!s.dateEmbauche)?"#a8d5b5":"#27ae60",border:"none",color:"#fff",fontWeight:600,cursor:"pointer"}}
        disabled={!s.nom||!s.dateEmbauche}
        onClick={()=>{onAdd({...s,tauxH:parseFloat(s.tauxH)||null,coef:isNaN(+s.coef)?s.coef:+s.coef});setS({nom:"",contrat:"CDI",coef:"",tauxH:"",abattement:false,dateEmbauche:""});}}>
        Ajouter
      </button>
    </div>
  );
}
function zoneColor(z){const c=["","#2ecc71","#27ae60","#f1c40f","#e67e22","#e74c3c","#9b59b6","#3498db","#1abc9c","#e91e63","#607d8b"];return c[z]||"#999";}

// ─── Styles ── Layout fixe 100vh, zéro scroll ─────────────────────────────────
const CSS={
  // Layout global : colonne verticale, hauteur fixe
  root:{fontFamily:"'Segoe UI',system-ui,sans-serif",height:"100vh",display:"flex",flexDirection:"column",background:"#eef1f6",color:"#1a1a2e",overflow:"hidden"},

  // Header compact
  header:{background:"linear-gradient(135deg,#1a3a5c,#0d2137)",color:"#fff",padding:"6px 16px",display:"flex",alignItems:"center",justifyContent:"space-between",flexShrink:0,height:44},
  headerL:{display:"flex",alignItems:"center",gap:10},
  logo:{width:28,height:28,borderRadius:7,background:"#e8a020",display:"flex",alignItems:"center",justifyContent:"center",fontWeight:900,fontSize:15,color:"#fff"},
  htitle:{fontWeight:700,fontSize:14,letterSpacing:.3},
  hsub:{fontSize:10,opacity:.6,marginLeft:6},
  headerR:{display:"flex",gap:6,alignItems:"center"},
  syncBadge:{fontSize:11,color:"rgba(255,255,255,.7)",padding:"2px 7px",background:"rgba(255,255,255,.15)",borderRadius:5},
  hsel:{padding:"3px 7px",borderRadius:5,border:"1px solid rgba(255,255,255,.25)",background:"rgba(255,255,255,.12)",color:"#fff",fontSize:12,cursor:"pointer"},

  // Barre de nav horizontale compacte
  nav:{background:"#fff",borderBottom:"2px solid #e0e6f0",padding:"0 16px",display:"flex",flexShrink:0},
  navBtn:{padding:"6px 14px",border:"none",background:"transparent",fontSize:12,cursor:"pointer",color:"#666",fontWeight:500,borderBottom:"2px solid transparent",marginBottom:-2},
  navOn:{color:"#1a3a5c",borderBottomColor:"#e8a020",fontWeight:700},

  // Toast
  toast:{background:"#27ae60",color:"#fff",textAlign:"center",padding:"5px",fontSize:12,fontWeight:600,flexShrink:0},
  toastErr:{background:"#e74c3c"},

  // Zone de contenu : flex grow, overflow hidden
  body:{flex:1,overflow:"hidden",padding:"8px 12px",display:"flex",flexDirection:"column",gap:6},

  // Layout saisie : 3 colonnes fixes
  saisieLayout:{flex:1,display:"grid",gridTemplateColumns:"160px 180px 1fr",gap:8,overflow:"hidden",minHeight:0},

  // Colonne 1 : semaines
  col1:{display:"flex",flexDirection:"column",gap:4,overflow:"hidden"},
  col1Title:{fontSize:10,fontWeight:700,color:"#1a3a5c",textTransform:"uppercase",letterSpacing:.5,padding:"0 2px"},
  semAddBox:{background:"#fff",borderRadius:8,padding:"8px 10px",boxShadow:"0 1px 3px rgba(0,0,0,.08)"},
  semAddRow:{display:"flex",gap:4,marginTop:4},
  semList:{flex:1,overflowY:"auto",display:"flex",flexDirection:"column",gap:3},
  semBtn:{padding:"5px 10px",borderRadius:7,border:"1.5px solid #c5d3e8",background:"#fff",cursor:"pointer",fontSize:11,fontWeight:500,color:"#555",textAlign:"left"},
  semBtnOn:{background:"#1a3a5c",color:"#fff",borderColor:"#1a3a5c"},

  // Colonne 2 : salariés
  col2:{display:"flex",flexDirection:"column",gap:4,overflow:"hidden"},
  col2Title:{fontSize:10,fontWeight:700,color:"#1a3a5c",textTransform:"uppercase",letterSpacing:.5,padding:"0 2px"},
  salList:{flex:1,overflowY:"auto",background:"#fff",borderRadius:8,boxShadow:"0 1px 3px rgba(0,0,0,.08)",overflow:"hidden"},
  salCard:{padding:"7px 10px",borderBottom:"1px solid #f0f3f8",cursor:"pointer",display:"flex",alignItems:"center",gap:6},
  salOn:{background:"#eef4ff",borderLeft:"3px solid #1a3a5c"},
  salNom:{fontWeight:600,fontSize:11,flex:1},
  salCheck:{fontSize:12,color:"#27ae60"},

  // Colonne 3 : formulaire saisie
  col3:{display:"flex",flexDirection:"column",gap:6,overflow:"hidden"},
  formCard:{background:"#fff",borderRadius:8,boxShadow:"0 1px 4px rgba(0,0,0,.08)",padding:"10px 14px",flex:1,display:"flex",flexDirection:"column",overflow:"hidden"},
  formHead:{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,paddingBottom:7,borderBottom:"2px solid #e8a020",flexShrink:0},
  formNom:{fontWeight:700,fontSize:14,color:"#1a3a5c"},
  formSub:{fontSize:10,color:"#aaa",marginTop:1},
  pills:{display:"flex",gap:6},

  // Table jours : compact
  jtbl:{width:"100%",borderCollapse:"collapse",fontSize:11},
  jth:{background:"#f0f4fa",padding:"4px 6px",fontWeight:700,fontSize:10,color:"#555",textAlign:"center",borderBottom:"1px solid #dde5f0",whiteSpace:"nowrap"},
  jtd:{padding:"4px 6px",borderBottom:"1px solid #f5f7fa",verticalAlign:"middle"},
  hInput:{width:52,padding:"3px 5px",borderRadius:5,border:"1.5px solid #d5dde8",fontSize:12,textAlign:"center",outline:"none"},
  chSel:{padding:"3px 5px",borderRadius:5,border:"1.5px solid #d5dde8",fontSize:11,background:"#fff",maxWidth:160},
  zSel:{padding:"3px 4px",borderRadius:5,border:"1.5px solid #d5dde8",fontSize:11,background:"#fff",width:44},

  // Bas du formulaire : primes + données mensuelles sur une ligne
  formBottom:{display:"flex",gap:10,flexShrink:0,marginTop:6,alignItems:"flex-start"},
  primeSection:{flex:1},
  mensuelSection:{flex:1},
  secTitle:{fontSize:10,fontWeight:700,color:"#1a3a5c",textTransform:"uppercase",letterSpacing:.5,marginBottom:4},
  primeRow:{display:"flex",gap:5,marginBottom:4,alignItems:"center"},
  mensuelRow:{display:"flex",gap:6,flexWrap:"wrap"},

  // Navigation salariés
  navSal:{display:"flex",justifyContent:"space-between",marginTop:6,flexShrink:0},

  // Inputs compacts
  input:{padding:"4px 8px",borderRadius:6,border:"1.5px solid #d5dde8",fontSize:11,outline:"none"},
  label:{fontSize:10,fontWeight:600,color:"#666"},
  preview:{fontSize:10,color:"#888",fontStyle:"italic",alignSelf:"center"},

  // Boutons compacts
  btnPrimary:{padding:"5px 12px",borderRadius:6,background:"#1a3a5c",border:"none",color:"#fff",fontWeight:700,fontSize:11,cursor:"pointer"},
  btnSec:{padding:"5px 12px",borderRadius:6,border:"1.5px solid #c5d3e8",background:"#fff",color:"#555",fontWeight:600,fontSize:11,cursor:"pointer"},
  btnExp:{padding:"6px 16px",borderRadius:7,background:"#e8a020",border:"none",color:"#fff",fontWeight:700,fontSize:12,cursor:"pointer"},
  btnAdd:{padding:"4px 10px",borderRadius:6,border:"1.5px dashed #e8a020",background:"#fff8ee",color:"#c07010",fontWeight:600,cursor:"pointer",fontSize:10},
  btnDel:{padding:"3px 7px",borderRadius:5,border:"1px solid #e74c3c",background:"#fff",color:"#e74c3c",cursor:"pointer",fontSize:12},
  btnDelSm:{padding:"2px 7px",borderRadius:4,border:"1px solid #e74c3c",background:"#fff",color:"#e74c3c",cursor:"pointer",fontSize:10},

  // Récap
  recapLayout:{flex:1,overflow:"auto"},
  recapBar:{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10,flexShrink:0},
  bigTitle:{fontSize:15,fontWeight:700,color:"#1a3a5c"},
  rtbl:{width:"100%",borderCollapse:"collapse",background:"#fff",borderRadius:8,overflow:"hidden",boxShadow:"0 1px 4px rgba(0,0,0,.08)",fontSize:12},
  rth:{background:"#1a3a5c",color:"#fff",padding:"7px 8px",fontWeight:600,textAlign:"center",fontSize:10,whiteSpace:"nowrap"},
  rtd:{padding:"7px 8px",textAlign:"center",borderBottom:"1px solid #f0f3f8"},

  // Chantiers
  chGrid:{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:10,overflowY:"auto",flex:1},
  chCard:{background:"#fff",borderRadius:8,padding:12,boxShadow:"0 1px 3px rgba(0,0,0,.08)"},
  zoneBadge:{color:"#fff",fontWeight:700,fontSize:11,padding:"2px 8px",borderRadius:16},

  // Salariés
  row:{display:"flex",gap:8,alignItems:"flex-end",flexWrap:"wrap"},
  field:{display:"flex",flexDirection:"column",gap:3},
  card:{background:"#fff",borderRadius:8,padding:14,boxShadow:"0 1px 4px rgba(0,0,0,.08)",marginBottom:10},
  cardTitle:{fontWeight:700,fontSize:13,color:"#1a3a5c",marginBottom:10},
};
