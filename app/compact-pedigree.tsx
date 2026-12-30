"use client";
import {useState} from "react";
import {generations,type Pedigree} from "./pedigree-data";

export type DisplayDepth=3|4|5;
export function defaultPedigreeDepth(ancestors:Pedigree):DisplayDepth{
 const deepest=Math.max(3,...Object.entries(ancestors).filter(([,a])=>!!a?.name.trim()).map(([pos])=>pos.length));
 return Math.min(5,deepest) as DisplayDepth;
}
export function pedigreeDiagramRows(depth:DisplayDepth){
 const rows=2**depth;
 return Array.from({length:rows},(_,row)=>generations.slice(0,depth).flatMap((gen,i)=>{
  const span=2**(depth-i-1);
  if(row%span)return [];
  const [position,label]=gen[row/span];
  return [{position,label,span,generation:i+1}];
 }));
}
// Native HTML table: each ancestor spans exactly the rows occupied by its two parents.
// Unlike a screenshot, names stay selectable and readable at every display scale.
export function CompactPedigreeDiagram({ancestors}:{ancestors:Pedigree}){
 const [chosen,Choose]=useState<DisplayDepth|null>(null);
 const depth=chosen??defaultPedigreeDepth(ancestors);
 const filled=Object.entries(ancestors).filter(([pos,a])=>pos.length<=depth&&!!a?.name.trim()).length;
 return <div className="compact-pedigree"><div className="compact-pedigree-tools"><label>Visa generationer<select aria-label="Antal generationer i stamtavlan" value={depth} onChange={e=>Choose(Number(e.target.value) as DisplayDepth)}>{[3,4,5].map(n=><option key={n} value={n}>{n} generationer</option>)}</select></label><span className="muted">{filled}/{2**(depth+1)-2} registrerade</span></div>
 <div className="compact-pedigree-scroll" tabIndex={0} role="region" aria-label="Stamtavla, rulla vid behov"><table className="compact-pedigree-table" style={{minWidth:depth*124}} aria-label={`Stamtavla – ${depth} generationer`}><thead><tr>{generations.slice(0,depth).map((_,i)=><th key={i} scope="col">Gen. {i+1}</th>)}</tr></thead><tbody>{pedigreeDiagramRows(depth).map((cells,row)=><tr key={row}>{cells.map(({position,label,span})=>{const a=ancestors[position],name=a?.name||"—";return <td key={position} rowSpan={span} className={(position.endsWith("F")?"ped-sire":"ped-dam")+(!a?.name?" ped-unknown":"")} title={label+": "+(a?.name||"Ej registrerad")+(a?.reg?" ("+a.reg+")":"")}><span className="compact-ped-name">{name}</span>{position.length===1&&<small>{label}</small>}</td>})}</tr>)}</tbody></table></div>
 <p className="muted compact-pedigree-hint">Far överst, mor underst. Rulla vid behov; fullständiga namn och registreringsnummer finns i detaljvyn.</p></div>
}
