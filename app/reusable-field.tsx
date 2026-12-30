"use client";
import {useId,useState} from "react";

/** A persistent suggestions picker: options are data from the authenticated stall. */
export default function ReusableField({label,value,options,required,onChange}:{label:string;value:string;options:string[];required?:boolean;onChange:(value:string)=>void}){
 const select=useId(),input=useId();
 // Keep the exact existing value even if another spelling was first saved.
 const [mode,M]=useState(options.includes(value)?"saved":value?"new":"new");
 const current=mode==="saved"&&options.includes(value)?"value:"+value:mode==="empty"?"empty":"new";
 return <div className="reusable-field"><label htmlFor={select}>{label}</label><select id={select} value={current} required={required&&mode!=="new"} onChange={e=>{
  const v=e.target.value;if(v==="new"){M("new");onChange("")}else if(v==="empty"){M("empty");onChange("")}else{M("saved");onChange(v.slice(6))}
 }}><option value="new">+ Skriv nytt värde</option>{!required&&<option value="empty">Inget valt</option>}{options.map(v=><option key={v} value={"value:"+v}>{v}</option>)}</select>{(mode==="new"||current==="new")&&<input id={input} aria-label={label+" – nytt värde"} type="text" placeholder={"Ange "+label.toLocaleLowerCase("sv-SE")} required={required} maxLength={4000} value={value} onChange={e=>onChange(e.target.value)}/>}</div>
}
