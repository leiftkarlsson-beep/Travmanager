"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {X,UserRound,Check,ChevronDown,Activity} from "lucide-react";
import {modules} from "./modules";
import {PedigreeView} from "./pedigree-panel";
import {normalizeBreeders} from "./pedigree-data";
import {horsePhotoURL,type HorsePhoto} from "./horse-photos";
import {horseStatistics,selectedHorseIds,type ProfileRecord} from "./presentation-data";
export type ProfileChoice={kind:"horses"|"staff";id:string};
type Keeper={id:string;name:string};
type Props={stall:string;records:ProfileRecord[];photos:HorsePhoto[];keepers:Record<string,Keeper[]>;choice:ProfileChoice|null;onOpen:(choice:ProfileChoice)=>void;onClose:()=>void};
const sortName=(a:ProfileRecord,b:ProfileRecord)=>(a.data.name||"").localeCompare(b.data.name||"","sv");
export function PassHorsePicker({horses,value,onChange,disabled,legacy}:{horses:ProfileRecord[];value:string[];onChange:(ids:string[])=>void;disabled:boolean;legacy?:string}){
 const [open,O]=useState(false);const list=[...horses].sort(sortName);
 return <div className="full passhorse-picker"><label>Passhästar ({value.length}/10)</label><button type="button" className="secondary passhorse-toggle" aria-expanded={open} disabled={disabled} onClick={()=>O(!open)}>{value.length?value.map(id=>list.find(h=>h.id===id)?.data.name).filter(Boolean).join(", "):"Välj upp till tio hästar"}<ChevronDown size={18}/></button>{open&&!disabled&&<div className="passhorse-options">{!list.length&&<p className="muted">Inga hästar i hästregistret.</p>}{list.map(h=>{const checked=value.includes(h.id);return <label key={h.id}><input type="checkbox" checked={checked} disabled={!checked&&value.length>=10} onChange={()=>onChange(checked?value.filter(id=>id!==h.id):[...value,h.id])}/><span>{h.data.name}{h.data.reg?" · "+h.data.reg:""}</span>{checked&&<Check size={17}/>}</label>})}</div>}{disabled&&<small>Passhästar tilldelas rollen Hästskötare.</small>}{legacy&&<p className="muted">Tidigare fritext (bevarad): {legacy}. Kontrollera urvalet innan du sparar.</p>}</div>
}
export function ProfileSelectors({records,onOpen,showStaff}:{records:ProfileRecord[];onOpen:(choice:ProfileChoice)=>void;showStaff:boolean}){
 return <section className="panel padded profile-selectors"><h2>Presentation</h2><div className="profile-selector-grid">{([["horses","Häst"],...(showStaff?[["staff","Personal"]]:[])] as ["horses"|"staff",string][]).map(([kind,label])=><div key={kind}><label htmlFor={"profile-"+kind}>{label}</label><select id={"profile-"+kind} value="" onChange={e=>{if(e.target.value)onOpen({kind,id:e.target.value})}}><option value="">Välj {label.toLowerCase()}</option>{records.filter(r=>r.module===kind).sort(sortName).map(r=><option key={r.id} value={r.id}>{r.data.name}</option>)}</select></div>)}</div></section>
}
const display=(v:number|null)=>v===null?"—":v.toLocaleString("sv-SE");
function Fields({data,module,skip=[]}:{data:Record<string,string>;module:string;skip?:string[]}){
 const fields=modules.find(m=>m.id===module)?.fields||[];
 const shown=fields.filter(([k])=>!["name","photo","source","horses",...skip].includes(k)&&data[k]);
 return shown.length?<dl className="profile-fields">{shown.map(([k,label])=><div key={k}><dt>{label}</dt><dd>{label==="Uppfödare"?normalizeBreeders(data[k]):data[k]}</dd></div>)}</dl>:<p className="muted">Inga ytterligare uppgifter registrerade.</p>;
}
export function HorseProfileLayout({photos,pedigree}:{photos:ReactNode;pedigree:ReactNode}){
 return <div className="horse-profile-layout"><div className="horse-photo-grid profile-gallery">{photos}</div><div className="profile-pedigree">{pedigree}</div></div>
}
export function ProfileDialog({stall,records,photos,keepers,choice,onOpen,onClose}:Props){
 const close=useRef<HTMLButtonElement>(null),dialog=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!choice)return;const previous=document.activeElement as HTMLElement;close.current?.focus();const handle=(e:KeyboardEvent)=>{if(e.key==="Escape"){onClose();return}if(e.key==="Tab"){const list=Array.from(dialog.current?.querySelectorAll<HTMLElement>("button:not([disabled]),a[href],summary,select:not([disabled]),[tabindex='0']")||[]);const first=list[0],last=list.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}};document.addEventListener("keydown",handle);return()=>{document.removeEventListener("keydown",handle);previous?.focus()}},[choice?.id]);
 if(!choice)return null;
 const r=records.find(r=>r.id===choice.id&&r.module===choice.kind);if(!r)return null;
 const related=records.filter(x=>x.horse===r.id),staff=choice.kind==="staff",stats=horseStatistics(related),imageList=photos.filter(p=>p.horse===r.id),portrait=imageList.find(p=>p.slot==="portrait");
 const horseList=selectedHorseIds(r.data).map(id=>records.find(x=>x.id===id&&x.module==="horses")).filter((x):x is ProfileRecord=>!!x);
 const namedKeepers=keepers[r.id]||[];
 const pedigree=related.filter(x=>x.module==="pedigree"),ancestry=Object.fromEntries(["father","mother","mf","breeder","siblings","offspring","link"].map(k=>[k,pedigree.find(x=>x.data[k])?.data[k]||r.data[k]||""]));
 return <div className="overlay profile-overlay"><div className={"dialog wide profile-dialog"+(staff?"":" horse-profile-dialog")} ref={dialog} role="dialog" aria-modal="true" aria-labelledby="profile-title"><div className="dialoghead"><div><small>{staff?"Personal":"Häst"}</small><h2 id="profile-title">{r.data.name}</h2></div><button ref={close} className="iconbtn" aria-label="Stäng presentation" onClick={onClose}><X/></button></div>
 {staff?<><div className="profile-person"><div className="profile-portrait">{portrait?<a href={horsePhotoURL(stall,r.id,"portrait",portrait.updated,true)} target="_blank" rel="noopener noreferrer"><img src={horsePhotoURL(stall,r.id,"portrait",portrait.updated,true)} alt={"Porträtt av "+r.data.name}/></a>:<UserRound size={52}/>}</div><div><h3>{r.data.role||"Roll ej registrerad"}</h3><Fields data={r.data} module="staff" skip={["role"]}/></div></div><section className="profile-section"><h3>Passhästar ({horseList.length})</h3>{horseList.length?<ul className="profile-horses">{horseList.map(h=><li key={h.id}><button type="button" className="textbtn" onClick={()=>onOpen({kind:"horses",id:h.id})}>{h.data.name}</button></li>)}</ul>:<p className="muted">Inga passhästar tilldelade.</p>}</section></>:<>
 <HorseProfileLayout photos={[["head","Huvudbild"],["side","Helkroppsbild"],["race","Tävlingsbild"]].map(([slot,title])=>{const p=imageList.find(p=>p.slot===slot);return <article className="horse-photo-card" key={slot}><div className="horse-photo-preview">{p?<a href={horsePhotoURL(stall,r.id,slot,p.updated)} target="_blank" rel="noopener noreferrer"><img src={horsePhotoURL(stall,r.id,slot,p.updated)} alt={title}/></a>:<div><Activity size={25}/><small>Ingen bild</small></div>}</div><div className="horse-photo-info"><b>{title}</b></div></article>})} pedigree={<PedigreeView key={stall+":"+r.id} stall={stall} horse={r.id} compact/>}/>
 {stats.test||String(r.data.source||"").startsWith("TEST")?<div className="notice">TEST – fiktiva Race Data-uppgifter kan förekomma.</div>:null}
 <section className="profile-section"><h3>Tävlingsstatistik</h3><div className="profile-stats">{[["Rekord",stats.record||"—"],["Startprissumma",stats.earnings===null?"—":display(stats.earnings)+" kr"],["Starter",display(stats.starts)],["Segrar",display(stats.wins)],["Andrapris",display(stats.seconds)],["Tredjepris",display(stats.thirds)]].map(([l,v])=><div key={l}><small>{l}</small><b>{v}</b></div>)}</div><p className="muted">{stats.basis}</p></section>
 <section className="profile-section"><h3>Hästskötare</h3>{namedKeepers.length?<div className="profile-horses">{namedKeepers.map(k=>records.some(x=>x.id===k.id&&x.module==="staff")?<button key={k.id} className="textbtn" onClick={()=>onOpen({kind:"staff",id:k.id})}>{k.name}</button>:<span key={k.id}>{k.name}</span>)}</div>:<p>{r.data.keeper?"Tidigare manuellt registrerad ansvarig: "+r.data.keeper:"Ingen hästskötare tilldelad"}</p>}</section>
 <section className="profile-section"><h3>Övriga stamtavleuppgifter</h3><Fields data={ancestry} module="pedigree" skip={["father","mother","mf"]}/></section>
 <section className="profile-section"><h3>Fem senaste starter</h3>{stats.latest.length?<div className="tablewrap"><table><thead><tr>{["Datum","Bana","Distans","Kusk","Placering","Tid","Prispengar"].map(l=><th key={l}>{l}</th>)}</tr></thead><tbody>{stats.latest.map(x=><tr key={x.id}>{["date","track","distance","driver","placement","km","earnings"].map(k=><td key={k}>{k==="placement"?x.data.placement||x.data.result||"—":x.data[k]||"—"}</td>)}</tr>)}</tbody></table></div>:<p className="muted">Inga registrerade starter.</p>}</section>
 <section className="profile-section"><h3>Hästuppgifter</h3><Fields data={r.data} module="horses" skip={["keeper"]}/></section>
 <section className="profile-section"><h3>Övriga uppgifter och historik</h3>{modules.filter(m=>m.horse&&related.some(x=>x.module===m.id)).map(m=><details key={m.id} className="profile-detail"><summary>{m.name} ({related.filter(x=>x.module===m.id).length})</summary>{related.filter(x=>x.module===m.id).map(x=><div className="profile-history" key={x.id}><b>{x.data.name||x.data.date||x.data.type||x.data.reason||m.name}</b><Fields data={x.data} module={m.id}/></div>)}</details>)}</section>
 </>}<div className="dialogfoot"><button className="secondary" onClick={onClose}>Stäng</button></div></div></div>
}
