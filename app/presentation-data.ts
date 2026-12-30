export type ProfileRecord={id:string;module:string;horse:string;data:Record<string,string>;updated:string};
export function selectedHorseIds(data:Record<string,string>):string[]{try{const ids=JSON.parse(data.horseIds||"[]");return Array.isArray(ids)?ids.filter((x:unknown)=>typeof x==="string"):[]}catch{return []}}
const num=(v?:string)=>v!==undefined&&v!==""&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
export function horseStatistics(related:ProfileRecord[]){
 const pedigree=related.filter(r=>r.module==="pedigree").sort((a,b)=>b.updated.localeCompare(a.updated));
 const official=pedigree.find(r=>["starts","wins","seconds","thirds","earnings","record"].some(k=>r.data[k]!==undefined&&r.data[k]!==""));
 const starts=related.filter(r=>r.module==="races"&&r.data.status==="Startad").sort((a,b)=>(b.data.date||"").localeCompare(a.data.date||"")||(b.data.time||"").localeCompare(a.data.time||""));
 // Do not infer lifetime totals from an incomplete history. Unknown placements are not zero.
 const results=starts.map(r=>num(r.data.placement||r.data.result));const total=num(official?.data.starts);
 const complete=total!==null&&starts.length===total&&results.every(n=>n!==null);
 const wins=num(official?.data.wins),seconds=num(official?.data.seconds),thirds=num(official?.data.thirds),earnings=num(official?.data.earnings);
 const count=(place:number)=>results.filter(p=>p===place).length;const usable=complete||(!official&&starts.length>0&&results.every(n=>n!==null));
 return {latest:starts.slice(0,5),starts:total??(starts.length||null),wins:wins??(usable?count(1):null),seconds:seconds??(usable?count(2):null),thirds:thirds??(usable?count(3):null),earnings:earnings??((complete||!official)&&starts.length&&starts.every(r=>num(r.data.earnings)!==null)?starts.reduce((n,r)=>n+Number(r.data.earnings),0):null),record:official?.data.record||"",basis:official?"Registrerad sammanställning i stamtavlan; saknade uppgifter från tillgängliga lopp där underlaget räcker.":"Endast registrerade starter (inte verifierad karriärstatistik).",test:related.some(r=>String(r.data.source||"").startsWith("TEST"))};
}
