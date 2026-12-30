type Step="F"|"M";
export type Position=string;
export const pedigreeDepth=5;
const first:[Position,string][]=[["F","Far"],["M","Mor"]];
const second:[Position,string][]=[["FF","Farfar"],["FM","Farmor"],["MF","Morfar"],["MM","Mormor"]];
export const generations:[Position,string][][]=[first,second];
while(generations.length<pedigreeDepth){generations.push(generations[generations.length-1].flatMap(([pos,label])=>[[pos+"F" as Position,label+"sfar"],[pos+"M" as Position,label+"smor"]] as [Position,string][]))}
export const positions=generations.flat().map(x=>x[0]);
export const pedigreeSize=positions.length;
export const positionLabel=(pos:Position)=>generations.flat().find(([k])=>k===pos)?.[1]||pos;
export type Ancestor={name:string;reg:string};
export type Pedigree=Partial<Record<Position,Ancestor>>;
const trim=(v:unknown)=>typeof v==="string"?v.trim().replace(/\s+/gu," "):"";
const normalize=(v:string)=>trim(v).normalize("NFKC").toLocaleLowerCase("sv-SE");
export const normalizeBreeders=(v:string)=>v.split(/\s*(?:&|;|\r?\n)\s*/u).map(x=>x.trim()).filter(Boolean).join(" & ");
export function validatePedigree(raw:unknown):Pedigree{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Ogiltig stamtavla.");
 const result:Pedigree={};
 if(Object.keys(raw).length>12000)throw Error("Högst 12 000 registrerade positioner per stamtavla.");
 for(const k of Object.keys(raw)){if(!/^[FM]{1,20}$/.test(k))throw Error("Ogiltig position i stamtavlan.");const a=(raw as Record<string,unknown>)[k];if(!a||typeof a!=="object"||Array.isArray(a))throw Error("Ogiltig förfader.");const item=a as Record<string,unknown>;if(typeof item.name!=="string"||typeof item.reg!=="string")throw Error("Ange namn och registreringsnummer som text.");const name=trim(item.name),reg=trim(item.reg);if(name.length>200||reg.length>100)throw Error("Namn får ha högst 200 tecken, registreringsnummer högst 100.");if(reg&&!name)throw Error("Ange även namnet på hästen med registreringsnummer.");if(name)result[k as Position]={name,reg}}
 return result;
}
type Node={parents:[string|null,string|null];sex?:string};
export type WrightContribution={ancestor:string;reg:string;n1:number;n2:number;fa:number;count:number;contribution:number};
export type Calculation={coefficient:number|null;known:number;total:number;complete:boolean;nameMatched:boolean;method:"Wright (1922)";pathCount:number;contributions:WrightContribution[]};
// Wright (1922): sum 2^-(n1+n2+1) * (1+FA) over independent ancestral paths.
// Unknown founders are unrelated; only pedigree information supplied in the five generations is used.
// A position without a name is a distinct anonymous horse if descendants are known.
export function calculatePedigree(p:Pedigree,subject?:Ancestor,depth=5):Calculation{
 if(depth!==5)return calculateMatrix(p,subject,depth);
 const known=positions.filter(k=>!!p[k]?.name).length,complete=known===pedigreeSize;
 const regsByName=new Map<string,Set<string>>();
 for(const a of positions.map(k=>p[k])){if(!a?.reg)continue;const n=normalize(a.name),id=normalize(a.reg);const regs=regsByName.get(n)||new Set();regs.add(id);regsByName.set(n,regs)}
 const nodes=new Map<string,Node>(),keys=new Map<string,string>(),counts=new Map<string,number>(),nameKeys=new Set<string>();
 const ensure=(id:string)=>{if(!nodes.has(id))nodes.set(id,{parents:[null,null]});return nodes.get(id)!};
 for(const pos of positions){
  const a=p[pos];let id="";
  if(a?.name){const n=normalize(a.name),regs=regsByName.get(n);if(!a.reg&&regs&&regs.size>1)throw Error("Flera hästar heter "+a.name+". Ange registreringsnummer på varje förekomst.");
   id=a.reg?"reg:"+normalize(a.reg):regs?.size===1?"reg:"+[...regs][0]:"name:"+n;
   if(subject&&(subject.reg&&a.reg&&normalize(subject.reg)===normalize(a.reg)||(!subject.reg||!a.reg)&&normalize(subject.name)===n))throw Error("Hästen själv kan inte vara sin egen förfader.");
   if(!a.reg)nameKeys.add(id);counts.set(id,(counts.get(id)||0)+1);
  }else if(positions.some(k=>k.startsWith(pos)&&k!==pos&&p[k]?.name))id="anonymous:"+pos;
  if(!id)continue;keys.set(pos,id);const node=ensure(id),sex=pos.at(-1)!;
  if(node.sex&&node.sex!==sex)throw Error("Samma förfader har angetts som både far och mor. Kontrollera namn och registreringsnummer.");node.sex=sex;
 }
 const root="subject";ensure(root);
 for(const pos of ["",...positions]){const id=pos?keys.get(pos):root;if(!id)continue;const node=ensure(id);for(const [i,suffix] of ["F","M"].entries()){const parent=keys.get(pos+suffix);if(!parent)continue;if(node.parents[i]&&node.parents[i]!==parent)throw Error("Motstridiga föräldrar för samma förfader. Kontrollera stamtavlan.");node.parents[i]=parent}}
 // Parents first, detect ancestry cycles across repeated identities.
 const visiting=new Set<string>(),done=new Set<string>(),order:string[]=[];
 function visit(id:string){if(done.has(id))return;if(visiting.has(id))throw Error("Stamtavlan innehåller en cirkel: en häst kan inte vara sin egen förfader.");visiting.add(id);for(const parent of ensure(id).parents)if(parent)visit(parent);visiting.delete(id);done.add(id);order.push(id)}
 for(const id of nodes.keys())visit(id);
 // Cache all directed paths from each horse to each ancestor, including the zero-edge self path.
 // Only paths that share no horse except their common endpoint form a valid Wright loop.
 type Path=string[];
 const paths=new Map<string,Map<string,Path[]>>();
 const coefficients=new Map<string,number>(),labels=new Map<string,Ancestor>();
 for(const [pos,id] of keys){const a=p[pos as Position];if(a?.name&&(!labels.has(id)||(!labels.get(id)?.reg&&a.reg)))labels.set(id,a)}
 const grouped=new Map<string,WrightContribution>();let pathCount=0,work=0,storedPaths=0;
 const limit=()=>{throw Error("Stamtavlan är för komplex för säker vägberäkning. Kontrollera återkommande hästidentiteter.")};
 for(const id of order){
  const [s,d]=ensure(id).parents;let f=0;
  if(s&&d){
   const sire=paths.get(s)!,dam=paths.get(d)!;
   for(const [ancestor,left] of sire){const right=dam.get(ancestor);if(!right)continue;
    const fa=coefficients.get(ancestor)!;
    for(const l of left)for(const r of right){
     if(++work>2000000)limit();
     const interior=new Set(l.slice(0,-1));if(r.slice(0,-1).some(x=>interior.has(x)))continue;
     const n1=l.length-1,n2=r.length-1,contribution=2**(-(n1+n2+1))*(1+fa);
     f+=contribution;
     if(id===root){pathCount++;const key=JSON.stringify([ancestor,n1,n2]);const existing=grouped.get(key);
      if(existing){existing.count++;existing.contribution+=contribution}else{const a=labels.get(ancestor);grouped.set(key,{ancestor:a?.name||"Okänd förfader",reg:a?.reg||"",n1,n2,fa,count:1,contribution})}
     }
    }
   }
  }
  coefficients.set(id,f);
  if(id===root)continue;
  const own=new Map<string,Path[]>([[id,[[id]]]]);
  for(const parent of [s,d])if(parent)for(const [ancestor,parentPaths] of paths.get(parent)!){
   const list=own.get(ancestor)||[];for(const path of parentPaths){if(++storedPaths>200000)limit();list.push([id,...path])}own.set(ancestor,list);
  }
  paths.set(id,own);
 }
 const [s,d]=ensure(root).parents;const coefficient=s&&d&&p.F?.name&&p.M?.name?coefficients.get(root)!:null;
 const contributions=[...grouped.values()].sort((a,b)=>b.contribution-a.contribution||a.ancestor.localeCompare(b.ancestor,"sv"));
 return {coefficient,known,total:pedigreeSize,complete,nameMatched:[...nameKeys].some(k=>(counts.get(k)||0)>1),method:"Wright (1922)",pathCount,contributions};
}
export const coefficientText=(n:number|null)=>n===null?"Otillräckligt underlag":(n*100).toLocaleString("sv-SE",{minimumFractionDigits:2,maximumFractionDigits:2})+" %";

export type MergeConflict={position:Position;current:Ancestor;incoming:Ancestor};
export function mergePedigrees(current:Pedigree,incoming:Pedigree,replace=false){
 const next:Pedigree={...current},conflicts:MergeConflict[]=[];let added=0,enriched=0,replaced=0,unchanged=0;
 for(const position of Object.keys(incoming)){const n=incoming[position];if(!n)continue;const old=current[position];if(!old){next[position]=n;added++;continue}
  const sameReg=!!old.reg&&!!n.reg&&normalize(old.reg)===normalize(n.reg);
  const sameName=normalize(old.name)===normalize(n.name)&&(!old.reg||!n.reg||sameReg);
  if(sameName){if(!old.reg&&n.reg){next[position]={...old,reg:n.reg};enriched++}else unchanged++;continue}
  // Do not silently overwrite a manual spelling or different identity.
  conflicts.push({position,current:old,incoming:n});if(replace){next[position]=n;replaced++}
 }
 return {ancestors:next,conflicts,added,enriched,replaced,unchanged};
}

// Sparse tabular relationship matrix (Wright/Henderson), equivalent to the
// independent-path formula. Memoized cells avoid building a 2^20 position tree.
export const depths=Array.from({length:18},(_,i)=>i+3);
export function calculateMatrix(p:Pedigree,subject:Ancestor|undefined,depth:number):Calculation{
 if(!Number.isInteger(depth)||depth<3||depth>20)throw Error("Välj 3–20 generationer.");
 const entries=Object.entries(p).filter(([k,a])=>k.length<=depth&&a?.name?.trim()) as [string,Ancestor][];
 const total=2**(depth+1)-2,known=entries.length;
 const regs=new Map<string,Set<string>>(),keys=new Map<string,string>(),nodes=new Map<string,{parents:[string|null,string|null];sex?:string}>(),count=new Map<string,number>(),nameKeys=new Set<string>();
 const ensure=(k:string)=>{if(!nodes.has(k))nodes.set(k,{parents:[null,null]});return nodes.get(k)!};
 for(const [,a] of entries)if(a.reg){const n=normalize(a.name),s=regs.get(n)||new Set();s.add(normalize(a.reg));regs.set(n,s)}
 for(const [pos,a] of entries){const n=normalize(a.name),r=regs.get(n);if(!a.reg&&r&&r.size>1)throw Error("Flera hästar heter "+a.name+". Ange registreringsnummer.");
  const id=a.reg?"reg:"+normalize(a.reg):r?.size===1?"reg:"+[...r][0]:"name:"+n;
  if(subject&&(subject.reg&&a.reg&&normalize(subject.reg)===normalize(a.reg)||(!subject.reg||!a.reg)&&normalize(subject.name)===n))throw Error("Hästen själv kan inte vara sin egen förfader.");
  if(!a.reg)nameKeys.add(id);count.set(id,(count.get(id)||0)+1);keys.set(pos,id);
  const node=ensure(id),sex=pos.at(-1)!;if(node.sex&&node.sex!==sex)throw Error("Samma förfader har angetts som både far och mor.");node.sex=sex;
 }
 for(const [pos] of entries)for(let i=1;i<pos.length;i++){const k=pos.slice(0,i);if(!keys.has(k)){keys.set(k,"anonymous:"+k);ensure("anonymous:"+k)}}
 const root="subject";ensure(root);
 for(const [pos,id] of [["",root] as [string,string],...keys])for(const [i,suffix] of ["F","M"].entries()){const parent=keys.get(pos+suffix);if(!parent)continue;const n=ensure(id);if(n.parents[i]&&n.parents[i]!==parent)throw Error("Motstridiga föräldrar för samma förfader.");n.parents[i]=parent}
 const order:string[]=[],seen=new Set<string>(),visiting=new Set<string>();
 function visit(id:string){if(seen.has(id))return;if(visiting.has(id))throw Error("Stamtavlan innehåller en cirkel.");visiting.add(id);for(const q of ensure(id).parents)if(q)visit(q);visiting.delete(id);seen.add(id);order.push(id)}
 visit(root);
 const ix=new Map(order.map((n,i)=>[n,i])),memo=new Map<number,number>(),size=order.length;
 const parents=order.map(n=>ensure(n).parents.map(parent=>parent===null?-1:ix.get(parent)!));
 let work=0;
 function cell(i:number,j:number):number{if(i<0||j<0)return 0;if(i<j)return cell(j,i);const k=i*size+j;const old=memo.get(k);if(old!==undefined)return old;if(++work>500000)throw Error("Stamtavlan är för omfattande för denna beräkning. Välj färre generationer.");
 const [f,m]=parents[i];const v=i===j?1+cell(f,m)/2:(cell(f,j)+cell(m,j))/2;memo.set(k,v);return v}
 const [f,m]=parents[size-1];const coefficient=f<0||m<0||!p.F?.name||!p.M?.name?null:cell(f,m)/2;
 return {coefficient,known,total,complete:known===total,nameMatched:[...nameKeys].some(k=>(count.get(k)||0)>1),method:"Wright (1922)",pathCount:0,contributions:[]};
}
export function normalizeDepth(raw:unknown){if(typeof raw!=="number"||!Number.isInteger(raw)||raw<3||raw>20)throw Error("Välj 3–20 generationer.");return raw}
export type ExternalCOI={value:number;url:string;checked:string};
export type COISettings={depth:number;st:ExternalCOI|null;breedly:ExternalCOI|null;computed?:{value:number|null;known:number;total:number;updated:string}};
export const defaultCOI=():COISettings=>({depth:5,st:null,breedly:null});
export function externalCOI(raw:unknown,source:"st"|"breedly"):ExternalCOI|null{
 if(raw===null||raw===undefined)return null;
 if(typeof raw!=="object"||Array.isArray(raw))throw Error("Ogiltigt källvärde.");
 const r=raw as Record<string,unknown>;if(typeof r.value!=="number"||!Number.isFinite(r.value)||r.value<0||r.value>100)throw Error("Ange en koefficient mellan 0 och 100 procent.");
 let url:URL;try{url=new URL(String(r.url||""))}catch{throw Error("Ange en giltig direktlänk till källan.")}
 const domain=source==="st"?"travsport.se":"breedly.com";
 if(url.protocol!=="https:"||url.username||url.password||!(url.hostname===domain||url.hostname.endsWith("."+domain))||url.pathname==="/"||url.href.length>1000)throw Error("Ange en hästspecifik HTTPS-länk från "+domain+".");
 const checked=String(r.checked||"");if(!/^\d{4}-\d{2}-\d{2}$/.test(checked)||Number.isNaN(Date.parse(checked))||new Date(checked).toISOString().slice(0,10)!==checked||checked>new Date().toISOString().slice(0,10))throw Error("Ange ett giltigt kontrolldatum (inte i framtiden).");
 return {value:r.value,url:url.href,checked};
}
export function matingPedigree(sire:Ancestor,dam:Ancestor,sp:Pedigree,dp:Pedigree):Pedigree{
 const out:Pedigree={F:sire,M:dam};for(const [k,v] of Object.entries(sp))if(k.length<20)out["F"+k]=v;for(const [k,v] of Object.entries(dp))if(k.length<20)out["M"+k]=v;return out
}
