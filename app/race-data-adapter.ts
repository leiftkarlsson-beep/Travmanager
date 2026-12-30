import {env} from "cloudflare:workers";
import {SOURCE,type Category} from "./race-data-shared";
// Internal normalized model, not the provider's wire schema.
type Race={key:string;date:string;track:string;distance:number;driver:string;method:string;position?:number;km?:string;prize?:number;time?:string;post:number;conditions:string;gear:string};
type Horse={key:string;reg:string;name:string;birth:string;gender:string;breed:string;father:string;mother:string;mf:string;breeder:string;owner:string;trainer:string;offspring:string[];siblings:string[];races:Race[]};
const race=(key:string,date:string,position?:number,prize?:number):Race=>({key,date,track:"Fiktiva Exempelbanan",distance:2140,driver:"Testkusk",method:"Autostart",post:4,conditions:"TEST – fiktiv proposition",gear:"Testutrustning",...(position?{position,prize,km:"1.15,2"}:{time:"18:30"})});
const fixtures:Horse[]=[
{key:"demo-001",reg:"TEST-RD-001",name:"Exempelhäst Aurora",birth:"2021-05-04",gender:"Sto",breed:"Varmblod",father:"Testfader A",mother:"Testmor A",mf:"Testmorfar A",breeder:"Fiktiv uppfödare",owner:"Fiktiv ägare",trainer:"Fiktiv tränare",offspring:["Exempelavkomma A"],siblings:["Exempelsyskon A"],races:[race("a1","2026-11-15",1,20000),race("a2","2026-12-10",3,8000),race("a3","2027-01-20")]},
{key:"demo-002",reg:"TEST-RD-002",name:"Exempelhäst Atlas",birth:"2022-04-15",gender:"Valack",breed:"Varmblod",father:"Testfader B",mother:"Testmor B",mf:"Testmorfar B",breeder:"Fiktiv uppfödare",owner:"Fiktiv ägare B",trainer:"Fiktiv tränare B",offspring:[],siblings:[],races:[race("b1","2026-12-12",2,12000),race("b2","2027-02-01")]}];
// Internal five-generation result; NOT the external provider wire schema.
export type RacePedigreeResult={reg:string;name:string;ancestors:Record<string,{name:string;reg:string}>};
export interface RaceDataAdapter{search(q:string):Promise<Horse[]>;horse(key:string):Promise<Horse|null>;pedigree(reg:string):Promise<RacePedigreeResult|null>;test():Promise<{ok:boolean;message:string}>}
function fixturePedigree(h:Horse):RacePedigreeResult{
 const ancestors:RacePedigreeResult["ancestors"]={};let positions=["F","M"];
 for(let generation=1;generation<=5;generation++){for(const p of positions){const name=p==="F"?h.father:p==="M"?h.mother:p==="MF"?h.mf:"Fiktiv "+h.key+" "+p;ancestors[p]={name,reg:h.reg+"-"+p}}positions=positions.flatMap(p=>[p+"F",p+"M"])}
 return {reg:h.reg,name:h.name,ancestors};
}
export const demoAdapter:RaceDataAdapter={async search(q){const s=q.trim().toLowerCase();return fixtures.filter(h=>[h.reg,h.name,h.trainer].some(v=>v.toLowerCase().includes(s)))},async horse(key){return fixtures.find(h=>h.key===key)||null},async pedigree(reg){const h=fixtures.find(x=>x.reg.trim().toUpperCase()===reg.trim().toUpperCase());return h?fixturePedigree(h):null},async test(){return {ok:true,message:"Testadapter OK. Ingen extern nätverksanslutning gjord."}}};
export function liveReadiness(){const e=env as unknown as Record<string,unknown>;return {credentialsConfigured:!!e.RACE_DATA_API_SECRET,liveAvailable:false,reason:"Skarp anslutning spärrad tills avtal, specifikation, autentiseringsmetod och datafält verifierats."}}
export function liveAdapter():RaceDataAdapter{throw Error("Skarp API-anslutning är inte godkänd eller implementerad.")}
export type Mapped={external:string;entity:string;category:Category;module:string;data:Record<string,string>};
export function mapHorse(h:Horse):Mapped[]{
 const out:Mapped[]=[];const add=(entity:string,category:Category,module:string,data:Record<string,string>)=>out.push({external:h.key+":"+entity+":"+category,entity,category,module,data:{...data,source:SOURCE}});
 const tally=h.races.filter(r=>r.position!==undefined),total=tally.reduce((n,r)=>n+(r.prize||0),0);
 add("horse","basic","horses",{name:h.name,reg:h.reg,gender:h.gender,birth:h.birth,breed:h.breed});
 add("horse","ownership","horses",{owner:h.owner,trainer:h.trainer,breeder:h.breeder});
 add("pedigree","pedigree","pedigree",{father:h.father,mother:h.mother,mf:h.mf,breeder:h.breeder,siblings:h.siblings.join(", "),offspring:h.offspring.join(", ")});
 add("pedigree","statistics","pedigree",{starts:String(tally.length),wins:String(tally.filter(r=>r.position===1).length),seconds:String(tally.filter(r=>r.position===2).length),thirds:String(tally.filter(r=>r.position===3).length),places:String(tally.filter(r=>r.position!<=3).length),record:tally.length?"1.15,2":"",earnings:String(total)});
 for(const r of h.races){const result=r.position!==undefined;const row={date:r.date,track:r.track,distance:String(r.distance),driver:r.driver,time:r.time||"",status:result?"Startad":"Planerad",result:result?String(r.position):"",placement:result?String(r.position):"",km:r.km||"",method:r.method,post:String(r.post),gear:r.gear,earnings:result?String(r.prize||0):"",notes:r.conditions};
 add("race:"+r.key,result?"results":"calendar","races",row);
 if(!result)add("race:"+r.key,"starts","races",{driver:r.driver,post:String(r.post),gear:r.gear,method:r.method,date:r.date,track:r.track,distance:String(r.distance),time:r.time||"",status:"Planerad"});
 if(result&&r.prize)add("prize:"+r.key,"prize","economy",{date:r.date,type:"Intäkt",category:"Prispengar",amount:String(r.prize),status:"Öppen",notes:SOURCE+" – ej bokfört eller verifierat; "+r.key});
 }
 for(const [i,name] of h.offspring.entries())add("offspring:"+i,"breeding","breeding",{name:"Avkomma: "+name,partner:h.father,notes:SOURCE+" – exempel på avkomma"});
 return out
}
