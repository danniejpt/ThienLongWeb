const fs=require("fs");const b=fs.readFileSync("src/SceneFolder/Songliao_War.Region");let p=14;const n=b.readUInt32LE(p);p+=4;const R=[];
for(let i=0;i<n;i++){const id=b.readUInt32LE(p),a=b.readUInt32LE(p+4),c=b.readUInt32LE(p+8);if(i<3)console.log(p,id,a,c);p+=12;const P=[];for(let k=0;k<c;k++){P.push([b.readFloatLE(p),b.readFloatLE(p+4),b.readFloatLE(p+8)]);p+=12}R.push({id,a,P})}
console.log("regions",n,"end",p,b.length,"levels",R.reduce((m,r)=>(m[r.a]=(m[r.a]||0)+1,m),{}));
fs.writeFileSync("region.json",JSON.stringify(R));
const w=fs.readFileSync("src/SceneFolder/Songliao_War.WCollision");console.log("wc",w.length);console.log(w.subarray(0,160).toString("hex").replace(/(.{8})/g,"$1 "));
const q=fs.readFileSync("src/SceneFolder/Songliao_War.path");console.log("path",q.length,q.readUInt16LE(0),q.readUInt16LE(2));
const D=JSON.parse(fs.readFileSync("dump.json"));const c={};for(const o of D.objs){const k=o.m;c[k]??={n:0,s:new Set};c[k].n++;c[k].s.add(o.s.map(v=>v.toFixed(2)).join())}
for(const[k,v]of Object.entries(c)){let m=[1e9,1e9,1e9],M=[-1e9,-1e9,-1e9];for(const s of D.meshes[k]||[])for(let i=0;i<s.pos.length;i++){m[i%3]=Math.min(m[i%3],s.pos[i]/100);M[i%3]=Math.max(M[i%3],s.pos[i]/100)}console.log(v.n,k,v.s.size,[...v.s].slice(0,2).join(" "),"|",m.map(x=>x.toFixed(1)).join(),"|",M.map(x=>x.toFixed(1)).join())}
