"use client";
import {useId,useState} from "react";
export type TaskPerson={id:string;name:string;role:string};
const key=(s:string)=>s.trim().replace(/\s+/g," ").normalize("NFKC").toLocaleLowerCase("sv-SE");
export function TaskNameField({value,options,disabled,onChange}:{value:string;options:string[];disabled:boolean;onChange:(name:string)=>void}){
 const input=useId(),select=useId();
 const matching=options.find(n=>key(n)===key(value));
 const [newTask,N]=useState(!matching);
 return <div className="task-name-field"><label htmlFor={select}>Arbetsuppgift</label><select id={select} disabled={disabled} value={newTask?"new":matching?"saved:"+matching:"new"} onChange={e=>{const v=e.target.value;if(v==="new"){N(true);onChange("")}else{N(false);onChange(v.slice(6))}}}><option value="new">+ Skriv ny arbetsuppgift</option>{options.map(name=><option key={name} value={"saved:"+name}>{name}</option>)}</select>{newTask&&<><label className="task-new-label" htmlFor={input}>Ny arbetsuppgift</label><input id={input} type="text" placeholder="Exempel: Mocka boxarna" value={value} required disabled={disabled} maxLength={4000} onChange={e=>onChange(e.target.value)}/><small className="muted">Sparas i rullistan när du sparar posten.</small></>} </div>
}
export function TaskPersonField({name,id,people,disabled,onChange}:{name:string;id:string;people:TaskPerson[];disabled:boolean;onChange:(id:string,name:string)=>void}){
 const select=useId(),person=people.find(p=>p.id===id);
 const legacy=!!name&&!person;
 return <div className="task-person-field"><label htmlFor={select}>Ansvarig</label><select id={select} disabled={disabled} value={person?"person:"+person.id:legacy?"legacy":""} onChange={e=>{const p=people.find(p=>"person:"+p.id===e.target.value);if(p)onChange(p.id,p.name);else if(e.target.value==="")onChange("","")}}><option value="">Ej tilldelad – välj person</option>{legacy&&<option value="legacy">Tidigare: {name}</option>}{people.map(p=><option key={p.id} value={"person:"+p.id}>{p.name}{p.role?" · "+p.role:""}{people.filter(x=>x.name===p.name&&x.role===p.role).length>1?" · "+p.id.slice(-6):""}</option>)}</select>{!people.length&&<small className="muted">Lägg till personal i Personal &amp; passhästar först.</small>}</div>
}
