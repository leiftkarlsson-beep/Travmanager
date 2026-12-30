import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import assert from "node:assert/strict";
import ts from "typescript";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
const require=createRequire(import.meta.url);
function load(file,overrides={}){
 const {outputText}=ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}});
 const module={exports:{}};
 new Function("require","module","exports",outputText)(id=>Object.hasOwn(overrides,id)?overrides[id]:require(id),module,module.exports);
 return module.exports;
}
const data=load("app/pedigree-data.ts");
const {defaultPedigreeDepth,pedigreeDiagramRows,CompactPedigreeDiagram}=load("app/compact-pedigree.tsx",{"./pedigree-data":data});
assert.equal(defaultPedigreeDepth({}),3);
const a=name=>({name,reg:"TEST-"+name});
for(const depth of [3,4,5]){
 const pedigree=Object.fromEntries(data.positions.filter(p=>p.length<=depth).map(p=>[p,a(p)]));
 assert.equal(defaultPedigreeDepth(pedigree),depth);
 const rows=pedigreeDiagramRows(depth);
 assert.equal(rows.length,2**depth);
 assert.equal(rows.flat().length,2**(depth+1)-2);
 const cells=new Set();
 const grid=Array.from({length:rows.length},()=>Array(depth).fill(""));
 rows.forEach((row,i)=>row.forEach(c=>{
  assert.ok(!cells.has(c.position));cells.add(c.position);
  for(let j=i;j<i+c.span;j++){assert.equal(grid[j][c.generation-1],"");grid[j][c.generation-1]=c.position;}
 }));
 grid.forEach(row=>row.forEach((p,i)=>{assert.equal(p.length,i+1);if(i)assert.equal(p.slice(0,-1),row[i-1]);}));
 const html=renderToStaticMarkup(React.createElement(CompactPedigreeDiagram,{ancestors:pedigree}));
 assert.equal((html.match(/<td /g)||[]).length,2**(depth+1)-2);
 assert.equal((html.match(/<th /g)||[]).length,depth);
 assert.ok(html.includes(`${depth} generationer`));assert.ok(html.includes(`${2**(depth+1)-2}/${2**(depth+1)-2}`));
 assert.ok(html.includes("Far: F (TEST-F)"));assert.ok(html.includes("Mor: M (TEST-M)"));
}
const profile=readFileSync("app/presentations.tsx","utf8");
assert.ok(profile.includes('<HorseProfileLayout photos='));
assert.ok(profile.indexOf('["head","Huvudbild"]')<profile.indexOf('["side","Helkroppsbild"]'));
assert.ok(profile.indexOf('["side","Helkroppsbild"]')<profile.indexOf('["race","Tävlingsbild"]'));
assert.ok(profile.includes('pedigree={<PedigreeView'));
const css=readFileSync("app/globals.css","utf8");
assert.ok(css.includes('.horse-profile-layout .profile-gallery{display:grid;grid-template-columns:minmax(0,1fr)'));
assert.ok(css.includes('@media(max-width:720px){.horse-profile-layout{grid-template-columns:1fr'));
assert.ok(css.includes('.compact-pedigree-scroll{max-width:100%;overflow:auto'));
console.log("PASS presentation layout: 3/4/5 generations, 14/30/62 positions, correct parent row spans, auto depth, responsive photo order and compact scroll region");
