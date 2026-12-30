"use client";
import {useEffect,useState} from "react";
import {Image as ImageIcon,Upload,Trash2} from "lucide-react";
export type HorsePhoto={horse?:string;slot:string;updated:string;size?:number};
const slots=[["head","Huvudbild","Närbild på hästens huvud"],["side","Helkroppsbild","Hela hästen fotograferad från sidan"],["race","Tävlingsbild","Hästen under tävling"]];
export function horsePhotoURL(stall:string,horse:string,slot?:string,version?:string,portrait=false){
 const q=new URLSearchParams(portrait?{stall,person:horse}:{stall,horse});if(slot)q.set("slot",slot);if(version)q.set("v",version);return "/api/horse-photos?"+q;
}
export default function HorsePhotos({stall,horse,editable,onChange,portrait=false}:{stall:string;horse?:string;editable:boolean;onChange:(photos:HorsePhoto[])=>void;portrait?:boolean}){
 const [photos,S]=useState<HorsePhoto[]>([]),[loading,L]=useState(true),[busy,B]=useState(""),[error,E]=useState(""),[notice,N]=useState("");
 const refresh=async()=>{if(!horse)return;const response=await fetch(horsePhotoURL(stall,horse,undefined,undefined,portrait),{cache:"no-store"});const data=await response.json() as {error?:string;photos:HorsePhoto[]};if(!response.ok)throw Error(data.error||"Bilderna kunde inte läsas.");S(data.photos);onChange(data.photos)};
 useEffect(()=>{let active=true;S([]);E("");N("");L(!!horse);if(horse)fetch(horsePhotoURL(stall,horse,undefined,undefined,portrait),{cache:"no-store"}).then(async r=>{const d=await r.json() as {error?:string;photos:HorsePhoto[]};if(!r.ok)throw Error(d.error);if(active)S(d.photos)}).catch(e=>{if(active)E(e.message)}).finally(()=>{if(active)L(false)});return()=>{active=false}},[stall,horse]);
 async function upload(slot:string,file?:File){
  if(!file||!horse||busy)return;E("");N("");
  if(!/\.jpe?g$/i.test(file.name)||file.type!=="image/jpeg"){E("Välj en bild i JPG-format (.jpg eller .jpeg).");return}
  if(file.size>5*1024*1024){E("Bilden får vara högst 5 MB.");return}
  B(slot);try{const r=await fetch(horsePhotoURL(stall,horse,slot,undefined,portrait),{method:"POST",headers:{"Content-Type":"image/jpeg"},body:file});const d=await r.json() as {error?:string;photos:HorsePhoto[]};if(!r.ok)throw Error(d.error);await refresh();N("Bilden är sparad.")}catch(e){E((e as Error).message)}finally{B("")}
 }
 async function remove(slot:string){
  if(!horse||busy||!confirm("Vill du ta bort den här bilden?"))return;E("");N("");B(slot);
  try{const r=await fetch(horsePhotoURL(stall,horse,slot,undefined,portrait),{method:"DELETE"});const d=await r.json() as {error?:string;photos:HorsePhoto[]};if(!r.ok)throw Error(d.error);await refresh();N("Bilden är borttagen.")}catch(e){E((e as Error).message)}finally{B("")}
 }
 return <section className="horse-photos"><div className="horse-photos-heading"><h3>{portrait?"Porträttfoto":"Bilder på hästen"}</h3><span>{photos.length} av {portrait?1:3}</span></div><p className="muted">{horse?"JPG-format · högst 5 MB per bild.":"Spara posten först för att kunna lägga till bilder."}</p>{error&&<div className="error" role="alert">{error}</div>}{notice&&<p role="status" className="photo-success">{notice}</p>}{loading?<p className="muted">Läser bilder…</p>:<div className={"horse-photo-grid "+(portrait?"portrait-grid":"")}>{(portrait?[["portrait","Porträttfoto","Foto på personen"]]:slots).map(([slot,title,description])=>{const photo=photos.find(p=>p.slot===slot);const url=horse&&photo?horsePhotoURL(stall,horse,slot,photo.updated,portrait):"";return <article className="horse-photo-card" key={slot}><div className="horse-photo-preview">{url?<a href={url} target="_blank" rel="noopener noreferrer" aria-label={"Visa "+title+" i full storlek"}><img src={url} alt={title}/></a>:<div><ImageIcon size={28}/><small>Ingen bild</small></div>}</div><div className="horse-photo-info"><b>{title}</b><small>{description}</small>{editable&&horse&&<div className="horse-photo-actions"><label className={"secondary photo-upload "+(busy?"photo-disabled":"")}><Upload size={15}/>{busy===slot?"Sparar…":photo?"Byt bild":"Ladda upp"}<input aria-label={title+" – välj JPG"} type="file" accept=".jpg,.jpeg,image/jpeg" disabled={!!busy} onChange={e=>{const f=e.target.files?.[0];e.target.value="";void upload(slot,f)}}/></label>{photo&&<button title={"Ta bort "+title.toLowerCase()} aria-label={"Ta bort "+title.toLowerCase()} type="button" className="iconbtn delete" disabled={!!busy} onClick={()=>remove(slot)}><Trash2 size={17}/></button>}</div>}</div></article>})}</div>}</section>
}
