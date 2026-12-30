"use client";
import {useEffect,useRef} from "react";
import {Download,Printer,X} from "lucide-react";
import chapters from "./manual-content.json";

export default function ManualDialog({onClose}:{onClose:()=>void}){
 const dialog=useRef<HTMLDivElement>(null),close=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;close.current?.focus();
  function key(e:KeyboardEvent){
   if(e.key==="Escape"){e.preventDefault();onClose();return}
   if(e.key==="Tab"){const list=Array.from(dialog.current?.querySelectorAll<HTMLElement>("button,a[href],summary,[tabindex='0']")||[]);const first=list[0],last=list.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}
  }
  document.addEventListener("keydown",key);
  return()=>{document.removeEventListener("keydown",key);previous?.focus()};
 },[onClose]);
 return <div className="overlay manual-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose()}}><div className="dialog wide manual-dialog" role="dialog" aria-modal="true" aria-labelledby="manual-title" ref={dialog}>
 <div className="manual-toolbar"><div><h2 id="manual-title">Användarmanual</h2><p className="muted">TravManager · version 2.4</p></div><div className="actions"><a className="secondary" href="/TravManager_Anvandarmanual.pdf" download="TravManager_Anvandarmanual_v2.4.pdf"><Download size={17}/> Ladda ner PDF</a><button type="button" className="primary" onClick={()=>window.print()}><Printer size={17}/> Skriv ut</button><button ref={close} className="iconbtn" aria-label="Stäng manual" onClick={onClose}><X/></button></div></div>
 <div className="manual-reader" tabIndex={0} aria-label="Användarmanual, läs och rulla"><div className="manual-cover"><img src="/trav-upplopp.png" alt="Fiktiv upploppsbild med travhästar"/><div><div className="manual-logo">TM</div><strong>TravManager · Bangz</strong><h1>Användarmanual</h1><p>Stallvardagen, samlad.</p><small>Version 2.4 · Privat testversion</small></div></div>
 <section className="manual-chapter manual-contents"><h2>Innehåll</h2><ol>{chapters.map((c,i)=><li key={i}><a href={"#manual-chapter-"+i}>{c.title}</a></li>)}</ol></section>
 {chapters.map((c,i)=><section className="manual-chapter" id={"manual-chapter-"+i} key={i}><h2>{c.title}</h2><p className="manual-intro">{c.intro}</p>{c.blocks.map(b=><div key={b.heading} className="manual-block"><h3>{b.heading}</h3><p>{b.text}</p></div>)}<aside className="manual-note">{c.note}</aside></section>)}</div>
 </div></div>;
}
