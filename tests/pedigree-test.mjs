import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import ts from "typescript";
import assert from "node:assert/strict";
const sql=new DatabaseSync(":memory:");sql.exec("PRAGMA foreign_keys=ON");
for(const f of readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())sql.exec(readFileSync("drizzle/"+f,"utf8").replaceAll("--> statement-breakpoint",""));
const db={prepare(q){return {bind(...args){const s=sql.prepare(q);return {first:async()=>s.get(...args)||null,all:async()=>({results:s.all(...args)}),run:async()=>({meta:{changes:Number(s.run(...args).changes)}})}}}},async batch(items){sql.exec("BEGIN");try{const results=[];for(const s of items)results.push(await s.run());sql.exec("COMMIT");return results}catch(e){sql.exec("ROLLBACK");throw e}}};
globalThis.tm={env:{DB:db},user:null,licenses:new Set(["trainer","other","staff","viewer","vet","vet2"])};
const imp=async source=>import("data:text/javascript;base64,"+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString("base64"));
tm.ped=await imp(readFileSync("app/pedigree-data.ts","utf8"));
const {positions,calculatePedigree:calc,validatePedigree:validate,normalizeBreeders}=tm.ped;
const a=(name,reg="")=>({name,reg});
assert.equal(positions.length,62);assert.equal(tm.ped.generations[3].length,16);assert.equal(tm.ped.generations[4].length,32);assert.equal(tm.ped.positionLabel("FFFFF"),"Farfarsfarsfarsfar");
assert.equal(calc({}).coefficient,null);
const oldThree=Object.fromEntries(positions.filter(k=>k.length<=3).map((k,i)=>[k,a("Old horse "+i,"OldReg"+i)]));assert.equal(calc(oldThree).known,14);assert.equal(calc(oldThree).complete,false);
const full=Object.fromEntries(positions.map((k,i)=>[k,a("Horse "+i,"Reg"+i)]));
assert.equal(calc(full).coefficient,0);assert.equal(calc(full).complete,true);
const deep={...full,FFFFF:a("Shared deep","SH"),MFFFF:a("Shared deep","SH")};
assert.equal(calc(deep).coefficient,1/512);
const gen4={...full,FFFF:a("Shared fourth","FOUR"),MFFF:a("Shared fourth","FOUR")};
// Identical individual must have identical parents at every occurrence.
gen4.MFFFF=gen4.FFFFF;gen4.MFFFM=gen4.FFFFM;assert.equal(calc(gen4).coefficient,1/128);
const half={F:a("Father"),M:a("Mother"),FF:a("Shared","X"),MF:a("Shared","X")};
assert.equal(calc(half).coefficient,.125);
assert.equal(calc(half).method,"Wright (1922)");
assert.equal(calc(half).pathCount,1);
assert.deepEqual(calc(half).contributions,[{ancestor:"Shared",reg:"X",n1:1,n2:1,fa:0,count:1,contribution:.125}]);
assert.equal(calc(deep).pathCount,1);assert.equal(calc(deep).contributions[0].n1,4);assert.equal(calc(deep).contributions[0].n2,4);
const inbred={...half,FFF:a("P","P"),MFF:a("P","P"),FFM:a("Q","Q"),MFM:a("Q","Q"),FFFF:a("B","B"),FFMF:a("B","B"),MFFF:a("B","B"),MFMF:a("B","B")};
assert.equal(calc(inbred).coefficient,.140625);
assert.deepEqual(calc(inbred).contributions,[{ancestor:"Shared",reg:"X",n1:1,n2:1,fa:.125,count:1,contribution:.140625}]);
const multiple={F:a("Father"),M:a("Mother"),FF:a("P"),FM:a("Q"),MF:a("R"),FFF:a("X","X"),FMF:a("X","X"),MFF:a("X","X")};
assert.equal(calc(multiple).coefficient,.0625);assert.equal(calc(multiple).pathCount,2);assert.equal(calc(multiple).contributions[0].count,2);
assert.equal(calc(full).pathCount,0);assert.deepEqual(calc(full).contributions,[]);
// Cross-check the explicit path summation against an independently computed relationship
// matrix on deterministic five-generation DAGs, with repeated and inbred ancestors.
let rng=123456;const random=n=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng%n};
for(let run=0;run<50;run++){
 const people=[];const byID=new Map();
 for(let depth=5;depth>=1;depth--)for(const sex of ["F","M"])for(let j=0;j<(depth===1?1:3);j++){
  const id=depth+sex+j,si=depth===5?-1:byID.get((depth+1)+"F"+random(3)),di=depth===5?-1:byID.get((depth+1)+"M"+random(3));byID.set(id,people.length);people.push({id,si,di});
 }
 const A=people.map(()=>Array(people.length).fill(0));
 for(const [i,{si,di}] of people.entries()){for(let j=0;j<i;j++)A[i][j]=A[j][i]=((si<0?0:A[si][j])+(di<0?0:A[di][j]))/2;A[i][i]=1+(si<0||di<0?0:A[si][di]/2)}
 const f=byID.get("1F0"),m=byID.get("1M0"),fixture={};
 function expand(i,pos){const {id,si,di}=people[i];fixture[pos]=a(id,id);if(si>=0)expand(si,pos+"F");if(di>=0)expand(di,pos+"M")}
 expand(f,"F");expand(m,"M");const result=calc(fixture);assert.equal(result.coefficient,A[f][m]/2);assert.equal(tm.ped.calculateMatrix(fixture,undefined,5).coefficient,result.coefficient);assert.equal(result.contributions.reduce((sum,c)=>sum+c.contribution,0),result.coefficient);
}

assert.equal(calc({...half,FM:a("Shared dam","Y"),MM:a("Shared dam","Y")}).coefficient,.25);
assert.equal(calc({F:a("Father"),M:a("Mother"),FF:a("First uncle"),MF:a("Second uncle"),FFF:a("Shared sire"),MFF:a("Shared sire"),FFM:a("Shared dam"),MFM:a("Shared dam")}).coefficient,.0625);
assert.equal(calc({F:a("Father"),M:a("Mother"),FF:a("Ancestor","A"),MF:a("Ancestor","B")}).coefficient,0);
assert.throws(()=>calc({F:a("Father"),M:a("Mother"),FF:a("Ancestor","A"),MF:a("Ancestor","B"),FFF:a("Ancestor")}),/Flera hästar/);
assert.throws(()=>calc({F:a("Father"),FF:a("Father")}),/cirkel/);
assert.throws(()=>calc({F:a("Father"),M:a("Father")}),/både far och mor/);
assert.throws(()=>calc({...half,FFF:a("A"),MFF:a("B")}),/Motstridiga/);
assert.throws(()=>calc({F:a("Target","ID")},a("Target","ID")),/sin egen/);
assert.throws(()=>validate({foo:a("Bad")}),/position/);
assert.equal(normalizeBreeders(" Anna; Bertil & Cecilia\n David "),"Anna & Bertil & Cecilia & David");
assert.equal(normalizeBreeders("Stall Namn, AB"),"Stall Namn, AB");
tm.shared=await imp(readFileSync("app/race-data-shared.ts","utf8"));
tm.adapter=await imp(readFileSync("app/race-data-adapter.ts","utf8").replace('import {env} from "cloudflare:workers";','const env=globalThis.tm.env;').replace(/import[^\n]+from "\.\/race-data-shared";/,'const {SOURCE}=globalThis.tm.shared;'));
const route=await imp(readFileSync("app/api/pedigree/route.ts","utf8").replace('import {env} from "cloudflare:workers";','const env=globalThis.tm.env;').replace('import {getAppUser,activeLicense} from "../../app-auth";','const getAppUser=async()=>tm.user;const activeLicense=async(db,id)=>tm.licenses.has(id)?{name:"Enterprise"}:null;').replace('import {calculatePedigree,validatePedigree,normalizeBreeders,mergePedigrees,type Pedigree} from "../../pedigree-data";','const {calculatePedigree,validatePedigree,normalizeBreeders,mergePedigrees}=tm.ped;').replace('import {defaultCOI,normalizeDepth,externalCOI,matingPedigree,type COISettings} from "../../pedigree-data";','const {defaultCOI,normalizeDepth,externalCOI,matingPedigree}=tm.ped;').replace('import {demoAdapter,liveReadiness} from "../../race-data-adapter";','const {demoAdapter,liveReadiness}=tm.adapter;'));
const stamp=new Date().toISOString();
for(const [id,owner] of [["stable","trainer"],["foreign","other"]])sql.prepare("INSERT INTO stalls VALUES(?,?,?,?,?)").run(id,id,owner,"Enterprise",stamp);
for(const [id,stall] of [["horse1","stable"],["horse2","stable"],["horse3","foreign"]])sql.prepare("INSERT INTO records VALUES(?,?,?,?,?,?)").run(id,stall,"horses","",JSON.stringify({name:id,reg:id,breeder:"Anna; Bertil"}),stamp);
sql.prepare("INSERT INTO records VALUES(?,?,?,?,?,?)").run("legacy","stable","pedigree","horse1",JSON.stringify({father:"Old sire",mother:"Old dam",mf:"Old damsire",starts:"10"}),stamp);
for(const [user,role,horses] of [["staff","Hästskötare",[]],["viewer","Hästägare",["horse1"]],["vet","Veterinär",["horse1"]],["vet2","Veterinär",["horse2"]]])sql.prepare("INSERT INTO members VALUES(?,?,?,?,?)").run("stable",user+"@test.invalid",role,"Aktiv",JSON.stringify(horses));
const login=id=>tm.user={userId:id,email:id+"@test.invalid"};
const get=async(stall="stable",horse="horse1")=>{const r=await route.GET(new Request("https://test.invalid/api/pedigree?stall="+stall+"&horse="+horse));return [r.status,await r.json()]};
const post=async(p,stall="stable",horse="horse1",origin="https://test.invalid")=>{const r=await route.POST(new Request("https://test.invalid/api/pedigree?stall="+stall+"&horse="+horse,{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({ancestors:p})}));return [r.status,await r.json()]};
assert.equal((await get())[0],401);login("trainer");let [status,out]=await get();assert.equal(status,200);assert.equal(out.source,"legacy");assert.equal(out.ancestors.MF.name,"Old damsire");assert.equal(out.breeder,"Anna & Bertil");
[status,out]=await post(half);assert.equal(status,200);assert.equal(out.calculation.coefficient,.125);assert.equal(out.calculation.method,"Wright (1922)");assert.equal(out.calculation.pathCount,1);assert.equal((await get())[1].source,"manual");assert.equal((await get())[1].ancestors.F.name,"Father");
assert.equal((await post(full))[0],200);assert.equal(sql.prepare("SELECT count(*) n FROM tm_horse_pedigrees").get().n,1);assert.equal((await get())[1].calculation.known,62);assert.equal((await post({F:a("Father"),FF:a("Father")}))[0],400);assert.equal((await get())[1].calculation.known,62);
assert.equal((await post(half,"stable","horse1","https://evil.invalid"))[0],403);
assert.equal((await get("stable","horse2"))[1].calculation.known,0);assert.equal((await get("stable","horse3"))[0],404);
login("staff");assert.equal((await get())[0],200);assert.equal((await post(half))[0],403);
login("viewer");assert.equal((await get())[0],403);
login("vet");assert.equal((await get())[0],200);assert.equal((await post(half))[0],403);login("vet2");assert.equal((await get())[0],403);
login("other");assert.equal((await get())[0],403);login("trainer");assert.equal((await get("foreign","horse3"))[0],403);
tm.licenses.delete("trainer");assert.equal((await get())[0],402);
assert.equal(JSON.parse(sql.prepare("SELECT payload FROM records WHERE id='legacy'").get().payload).starts,"10");
tm.licenses.add("trainer");tm.mod=await imp(readFileSync("app/modules.ts","utf8"));
const stallApi=await imp(readFileSync("app/api/stall/route.ts","utf8").replace('import {env} from "cloudflare:workers";','const env=globalThis.tm.env;').replace('import {getAppUser,activeLicense} from "../../app-auth";','const getAppUser=async()=>tm.user;const activeLicense=async(db,id)=>tm.licenses.has(id)?{name:"Enterprise",horse_limit:0}:null;').replace('import {modules,roles,plans} from "../../modules";','const {modules,roles,plans}=tm.mod;'));
const save=async(body)=>stallApi.POST(new Request("https://test.invalid/api/stall",{method:"POST",headers:{origin:"https://test.invalid","content-type":"application/json"},body:JSON.stringify({stall:"stable",action:"save",...body})}));
let r=await save({module:"horses",id:"horse1",data:{name:"horse1",reg:"horse1",breeder:"Anna; Bertil & Cecilia"}});assert.equal(r.status,200);assert.equal(JSON.parse(sql.prepare("SELECT payload FROM records WHERE id='horse1'").get().payload).breeder,"Anna & Bertil & Cecilia");
r=await save({module:"pedigree",id:"legacy",horse:"horse1",data:{father:"Old sire",mother:"Old dam",mf:"Old damsire",starts:"10",breeder:"Anna & Bertil"}});assert.equal(r.status,200);assert.equal(JSON.parse(sql.prepare("SELECT payload FROM records WHERE id='legacy'").get().payload).breeder,"Anna & Bertil");
// Legacy 3 generation manual row continues to work without conversion.
sql.prepare("INSERT INTO tm_horse_pedigrees(stall,horse,ancestors,updated,actor) VALUES(?,?,?,?,?)").run("stable","horse2",JSON.stringify(oldThree),stamp,"trainer@test.invalid");
assert.equal((await get("stable","horse2"))[1].calculation.known,14);assert.equal((await get("stable","horse2"))[1].calculation.total,62);
const apiAction=async(b,horse="horse1")=>{const r=await route.POST(new Request("https://test.invalid/api/pedigree?stall=stable&horse="+horse,{method:"POST",headers:{origin:"https://test.invalid","content-type":"application/json"},body:JSON.stringify(b)}));return [r.status,await r.json()]};
assert.equal((await apiAction({action:"preview-import",mode:"live"}))[0],409);
assert.equal((await apiAction({action:"preview-import",mode:"test"}))[0],404);
sql.prepare("INSERT INTO records VALUES(?,?,?,?,?,?)").run("testhorse","stable","horses","",JSON.stringify({name:"Exempelhäst Aurora",reg:"TEST-RD-001",source:"TEST – Race Data"}),stamp);
assert.equal((await get("stable","testhorse"))[1].api.testEligible,true);
assert.equal((await post({F:a("Manual father"),M:a("Testmor A")},"stable","testhorse"))[0],200);
let [st,preview]=await apiAction({action:"preview-import",mode:"test"},"testhorse");assert.equal(st,200);assert.equal(Object.keys(preview.incoming).length,62);assert.equal(preview.conflicts.length,1);assert.equal(preview.ancestors.F.name,"Manual father");assert.equal(preview.ancestors.M.reg,"TEST-RD-001-M");assert.equal((await get("stable","testhorse"))[1].calculation.known,2);
assert.equal((await apiAction({action:"apply-import",mode:"test",token:preview.token},"testhorse"))[0],409);
assert.equal((await apiAction({action:"apply-import",mode:"test",token:preview.token,confirm:true},"testhorse"))[0],200);
let saved=(await get("stable","testhorse"))[1];assert.equal(saved.ancestors.F.name,"Manual father");assert.equal(saved.calculation.known,62);assert.equal(saved.source,"race-data-test");assert.equal(saved.test,true);
assert.equal((await apiAction({action:"apply-import",mode:"test",token:preview.token,confirm:true},"testhorse"))[0],409);
[st,preview]=await apiAction({action:"preview-import",mode:"test",replace:true},"testhorse");assert.equal(st,200);assert.equal(preview.replaced,1);
assert.equal((await apiAction({action:"apply-import",mode:"test",replace:true,token:preview.token,confirm:true},"testhorse"))[0],200);
assert.equal((await get("stable","testhorse"))[1].ancestors.F.name,"Testfader A");
assert.equal(sql.prepare("SELECT count(*) n FROM rd_logs WHERE stall='stable'").get().n,2);
sql.prepare("INSERT INTO rd_settings VALUES('global',0,'{}',?)").run(stamp);assert.equal((await apiAction({action:"preview-import",mode:"test"},"testhorse"))[0],409);
login("staff");assert.equal((await apiAction({action:"preview-import",mode:"test"},"testhorse"))[0],403);login("trainer");
const ui=readFileSync("app/dashboard.tsx","utf8");assert.ok(ui.includes('<BreederField'));assert.ok(ui.includes('<PedigreeRegister'));assert.ok(ui.includes('<PedigreeView'));const profile=readFileSync("app/presentations.tsx","utf8");assert.ok(profile.indexOf('<PedigreeView')>profile.indexOf('profile-gallery'));assert.ok(profile.indexOf('<PedigreeView')<profile.indexOf('Tävlingsstatistik'));
console.log("PASS pedigree: all 62 positions, Wright path sums, inbred common ancestor FA, independent loops, 50 matrix cross-checks, unrelated/half/full-sib/first-cousin coefficients, unique IDs, ambiguity/cycle/conflict rejection, legacy fallback, unique persistence, permissions, breeder separators, register and gallery");

// Extended matrix and explicit source provenance: no external values fabricated.
const ext={F:a("S"),M:a("D"),FFFFFF:a("Deep shared","DEE"),MFFFFF:a("Deep shared","DEE")};
assert.equal(tm.ped.calculateMatrix(half,undefined,20).coefficient,.125);
assert.equal(tm.ped.calculateMatrix(inbred,undefined,20).coefficient,.140625);
assert.equal(tm.ped.calculateMatrix(ext,undefined,20).total,2097150);
assert.throws(()=>validate({["F".repeat(21)]:a("Bad")}),/position/);
assert.equal(validate({["F".repeat(20)]:a("Deep")})["F".repeat(20)].name,"Deep");
assert.equal(tm.ped.calculateMatrix({F:a("S"),M:a("D"),FFFFFF:a("A","A"),MFFFFF:a("A","A")},undefined,10).coefficient,1/2048);
assert.throws(()=>tm.ped.externalCOI({value:5,url:"https://other.invalid/horse",checked:"2026-01-01"},"st"),/travsport/);
assert.equal(tm.ped.externalCOI({value:0,url:"https://breedly.com/horse/123",checked:"2026-01-01"},"breedly").value,0);
login("trainer");
const external={value:9.52,url:"https://sportapp.travsport.se/sportinfo/horse/ts123/pedigree",checked:"2026-01-01"};
const br={value:9.68,url:"https://www.breedly.com/horse/example-123",checked:"2026-01-01"};
assert.equal((await apiAction({action:"save-coi",depth:20,st:external,breedly:br}))[0],200);
let settings=(await get())[1];assert.equal(settings.settings.depth,20);assert.equal(settings.settings.st.value,9.52);assert.equal(settings.settings.breedly.value,9.68);assert.equal(settings.calculation.total,2097150);
assert.equal((await apiAction({action:"save-coi",depth:21,st:external,breedly:br}))[0],400);
assert.equal((await apiAction({action:"save-coi",depth:7,st:external,breedly:br},"testhorse"))[0],400);
assert.equal((await get("stable","horse2"))[1].settings.st,null);
assert.equal((await apiAction({action:"test-mating",depth:7,other:"horse3",as:"sire"}))[0],404);
assert.equal((await apiAction({action:"test-mating",depth:7,other:"horse2",as:"sire"}))[0],200);
login("staff");assert.equal((await apiAction({action:"save-coi",depth:7,st:null,breedly:null}))[0],403);
console.log("PASS extended COI: 20 gen sparse matrix, source validation, stored settings, isolation, test data separation and test mating");
