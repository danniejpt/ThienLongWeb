const sharp=require("E:/ThienLongWeb/node_modules/sharp"),fs=require("fs");const R=JSON.parse(fs.readFileSync("region.json"));
const S=4,W=320*S;const poly=lv=>R.filter(r=>lv.includes(r.a)).map(r=>`<polygon points="${r.P.map(p=>(p[0]*S).toFixed(1)+","+(p[1]*S).toFixed(1)).join(" ")}" fill="${r.a?"#00f":"#f00"}" fill-opacity=".45" stroke="${r.a?"#008":"#800"}" stroke-width="1"/>`).join("");
const pts=[[19,88],[297,233],[107,80],[158,88],[210,80],[107,238],[159,230],[210,238],[119,63],[198,63],[122,30],[195,30],[198,255],[119,255],[195,288],[122,288],[159,24],[159,297],[106,160],[159,160],[210,160]];
(async()=>{
await sharp({create:{width:W,height:W,channels:3,background:"#fff"}}).composite([{input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}">${poly([0,1])}${pts.map(([x,z])=>`<circle cx="${x*S}" cy="${z*S}" r="6" fill="#0a0"/>`).join("")}</svg>`)}]).png().toFile("region.png")})().catch(e=>console.log(e.message));
let mm=[1e9,-1e9];for(const r of R)for(const p of r.P){mm[0]=Math.min(mm[0],p[0],p[1]);mm[1]=Math.max(mm[1],p[0],p[1])}console.log(mm)
