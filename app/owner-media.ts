export const categories=["Träning","Värmning","Loppkommentar","Övrigt"];
export const MAX_SECONDS={audio:180,video:150};
export const MAX_BYTES={audio:3*1024*1024,video:30*1024*1024};
export const mediaQuota=(name:string)=>({amatör:1,amateur:1,small:5,professional:20,enterprise:100}[name.toLowerCase()]||1)*1024**3;
export type Kind="audio"|"video";
// Inspect actual container metadata rather than trusting a duration supplied by the client.
export function inspectMedia(b:Uint8Array,kind:Kind):{type:string;duration:number}|null{
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength);let duration=0,video=false,audio=false;
 try{
 if(b.length>16&&String.fromCharCode(...b.slice(4,8))==="ftyp"){
  type Box={type:string;a:number;z:number};
  const boxes=(start:number,end:number):Box[]=>{const out:Box[]=[];let p=start;while(p+8<=end){let n=v.getUint32(p),h=8;const type=String.fromCharCode(...b.slice(p+4,p+8));if(n===1){n=Number(v.getBigUint64(p+8));h=16}if(n===0)n=end-p;if(n<h||p+n>end)throw Error();out.push({type,a:p+h,z:p+n});p+=n}if(p!==end)throw Error();return out};
  const roots=boxes(0,b.length),moov=roots.find(x=>x.type==="moov");if(!moov||!roots.some(x=>x.type==="mdat"))return null;
  const times=new Map<number,number>(),defaults=new Map<number,number>(),ends=new Map<number,number>();
  const children=boxes(moov.a,moov.z);
  function time(q:Box){const version=b[q.a],at=q.a+(version===1?20:12),scale=v.getUint32(at),ticks=version===1?Number(v.getBigUint64(at+4)):v.getUint32(at+4);if(scale&&ticks!==0xffffffff&&ticks<Number.MAX_SAFE_INTEGER)duration=Math.max(duration,ticks/scale);return scale}
  for(const q of children){
   if(q.type==="mvhd")time(q);
   if(q.type==="mvex")for(const x of boxes(q.a,q.z))if(x.type==="trex")defaults.set(v.getUint32(x.a+4),v.getUint32(x.a+12));
   if(q.type!=="trak")continue;
   const tr=boxes(q.a,q.z),tk=tr.find(x=>x.type==="tkhd"),md=tr.find(x=>x.type==="mdia");if(!tk||!md)throw Error();const track=v.getUint32(tk.a+(b[tk.a]===1?20:12));const w=v.getUint32(tk.z-8)/65536,hg=v.getUint32(tk.z-4)/65536;if(w*hg>1280*720||Math.max(w,hg)>1280)throw Error();
   for(const x of boxes(md.a,md.z)){if(x.type==="mdhd")times.set(track,time(x));if(x.type==="hdlr"){const handler=String.fromCharCode(...b.slice(x.a+8,x.a+12));if(handler==="vide")video=true;if(handler==="soun")audio=true}}
  }
  for(const fragment of roots.filter(x=>x.type==="moof"))for(const traf of boxes(fragment.a,fragment.z).filter(x=>x.type==="traf")){
   const tr=boxes(traf.a,traf.z),tf=tr.find(x=>x.type==="tfhd"),td=tr.find(x=>x.type==="tfdt");if(!tf)throw Error();const flags=v.getUint32(tf.a)&0xffffff,track=v.getUint32(tf.a+4),scale=times.get(track);if(!scale)throw Error();let p=tf.a+8;if(flags&1)p+=8;if(flags&2)p+=4;const def=flags&8?v.getUint32(p):defaults.get(track)||0;let ticks=td?(b[td.a]===1?Number(v.getBigUint64(td.a+4)):v.getUint32(td.a+4)):(ends.get(track)||0);
   for(const run of tr.filter(x=>x.type==="trun")){const fl=v.getUint32(run.a)&0xffffff,count=v.getUint32(run.a+4);if(count>1000000)throw Error();let p=run.a+8;if(fl&1)p+=4;if(fl&4)p+=4;for(let i=0;i<count;i++){const d=fl&0x100?v.getUint32(p):def;if(!d)throw Error();ticks+=d;if(fl&0x100)p+=4;if(fl&0x200)p+=4;if(fl&0x400)p+=4;if(fl&0x800)p+=4;if(p>run.z)throw Error()}}
   ends.set(track,ticks);duration=Math.max(duration,ticks/scale);
  }
  if(duration>0&&duration<=MAX_SECONDS[kind]&&(kind==="video"?video:audio&&!video))return {type:kind+"/mp4",duration};return null;
 }
 if(kind==="audio"&&(b[0]===0xff||String.fromCharCode(...b.slice(0,3))==="ID3")){
  let p=0,frames=0;if(b[0]===73){if(b.length<10)throw Error();p=10+((b[6]&127)<<21)+((b[7]&127)<<14)+((b[8]&127)<<7)+(b[9]&127)}
  while(p+4<=b.length){if(b.length-p===128&&String.fromCharCode(...b.slice(p,p+3))==="TAG"){p=b.length;break}const h=v.getUint32(p),version=(h>>>19)&3,layer=(h>>>17)&3,rate=(h>>>12)&15,sr=(h>>>10)&3;if((h>>>21)!==2047||version===1||layer!==1||rate===0||rate===15||sr===3)throw Error();
   const hz=[44100,48000,32000][sr]/(version===3?1:version===2?2:4),kb=(version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[rate];const len=Math.floor((version===3?144000:72000)*kb/hz)+((h>>>9)&1);if(p+len>b.length||len<4)throw Error();duration+=(version===3?1152:576)/hz;frames++;p+=len;if(duration>180)return null
  }if(p===b.length&&frames>1)return {type:"audio/mpeg",duration};return null;
 }
 if(b.length>16&&v.getUint32(0)===0x1a45dfa3){
  let scale=1000000,maxTimestamp=0,declared=0,cluster=0,width=0,height=0,blocks=0;
  const vint=(p:number,id=false)=>{let mask=128,n=1;while(n<=8&&!(b[p]&mask)){mask>>=1;n++}if(n>8||p+n>b.length)throw Error();let val=id?b[p]:b[p]&~mask,unknown=!id&&val===mask-1;for(let i=1;i<n;i++){val=val*256+b[p+i];unknown=unknown&&b[p+i]===255}return {val,n,unknown}};
  const uint=(a:number,z:number)=>{if(z-a>8)throw Error();let x=0;while(a<z)x=x*256+b[a++];return x};
  const walk=(start:number,end:number,depth:number)=>{if(depth>12)throw Error();let p=start;while(p<end){const i=vint(p,true),l=vint(p+i.n),a=p+i.n+l.n,z=l.unknown?end:a+l.val;if(z>end||z<a)throw Error();if(l.unknown&&![0x18538067,0x1f43b675].includes(i.val))throw Error();
   switch(i.val){case 0x18538067:case 0x1549a966:case 0x1654ae6b:case 0xae:case 0xe0:case 0xe1:case 0x1f43b675:case 0xa0:walk(a,z,depth+1);break;
   case 0x2ad7b1:scale=uint(a,z);break;
   case 0x4489:declared=z-a===8?v.getFloat64(a):z-a===4?v.getFloat32(a):0;break;
   case 0x83:{const t=uint(a,z);video ||=t===1;audio ||=t===2;break}
   case 0xb0:width=uint(a,z);break;case 0xba:height=uint(a,z);break;
   case 0xe7:cluster=uint(a,z);break;
   case 0xa3:case 0xa1:{const tr=vint(a);if(a+tr.n+3>z)throw Error();maxTimestamp=Math.max(maxTimestamp,cluster+v.getInt16(a+tr.n));blocks++;break}
   }p=z;
  }};walk(0,b.length,0);
  duration=Math.max(declared*scale/1e9,maxTimestamp*scale/1e9+0.12);
  if(blocks&&Number.isFinite(duration)&&duration>0&&duration<=MAX_SECONDS[kind]&&(kind==="video"?video&&width>0&&height>0&&width*height<=1280*720&&Math.max(width,height)<=1280:audio&&!video))return {type:kind+"/webm",duration};
 }
 }catch{}return null;
}
