export type Track={name:string;address:string;city:string;country:string};
export const clean=(v:unknown)=>typeof v==="string"?v.trim().replace(/\s+/gu," "):"";
export const normal=(v:unknown)=>clean(v).normalize("NFKC").toLocaleLowerCase("sv-SE");
export const trackKey=(t:Track)=>JSON.stringify([normal(t.name),normal(t.country)]);
export const trackLabel=(t:Track)=>[t.name,t.address||"Adress saknas",t.city||"Ort saknas",t.country].join(" · ");
export const sortTracks=(ts:Track[])=>ts.sort((a,b)=>a.name.localeCompare(b.name,"sv")||a.country.localeCompare(b.country,"sv"));
export function validateTrack(raw:unknown):Track{
 if(!raw||typeof raw!=="object")throw Error("Ogiltig rad.");
 const x=raw as Record<string,unknown>,t={name:clean(x.name),address:clean(x.address),city:clean(x.city),country:clean(x.country)};
 if(!t.name||!t.country||Object.values(t).some(v=>v.length>300))throw Error("Varje bana behöver namn och land (max 300 tecken per fält). Adress och ort får vara tomma.");
 return t;
}
// Semicolon, comma or tab; standard quoted CSV including escaped quotes and line breaks.
export function parseTrackCSV(input:string):Track[]{
 if(input.length>2_000_000)throw Error("CSV-filen får vara högst 2 MB.");
 const source=input.replace(/^\uFEFF/,"");const first=source.split(/\r?\n/,1)[0];const sep=first.includes(";")?";":first.includes("\t")?"\t":",";
 const rows:string[][]=[];let row:string[]=[],value="",quoted=false,closed=false;
 const cell=()=>{row.push(value);value="";closed=false};const line=()=>{cell();if(row.some(v=>v.trim()))rows.push(row);row=[]};
 for(let i=0;i<source.length;i++){const ch=source[i];
 if(quoted){if(ch==='"'){if(source[i+1]==='"'){value+='"';i++}else{quoted=false;closed=true}}else value+=ch;continue}
 if(ch===sep){cell();continue}if(ch==="\n"||ch==="\r"){if(ch==="\r"&&source[i+1]==="\n")i++;line();continue}
 if(ch==='"'&&!value&&!closed){quoted=true;continue}if(closed||ch==='"')throw Error("CSV-filen innehåller en felaktig citering.");value+=ch;
 }
 if(quoted)throw Error("CSV-filen har ett oavslutat citattecken.");if(value||row.length||closed)line();
 const header=(rows.shift()||[]).map(normal);const idx=(names:string[])=>header.findIndex(x=>names.includes(x));
 const n=idx(["bana","travbana","namn","name","track"]),a=idx(["adress","address"]),c=idx(["ort","stad","city","town"]),country=idx(["land","country"]);
 if(n<0||country<0)throw Error("CSV-filen måste innehålla kolumner för Bana/Namn och Land. Adress och Ort är valfria.");
 if(!rows.length||rows.length>5000)throw Error("Importen måste innehålla 1–5000 banor.");
 return rows.map((r,i)=>{try{return validateTrack({name:r[n],address:r[a],city:r[c],country:r[country]})}catch(e){throw Error("Rad "+(i+2)+": "+(e as Error).message)}});
}
