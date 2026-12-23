// Original spot illustrations for research mail. Render with node scripts/brand/draw-notes.mjs.
// Same static assets for all readers, with no personal data, counters or remote thumbnails.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const dir = "client/public/brand/notes";
mkdirSync(dir, {recursive:true});
const ink="#202c2c", orange="#ff6236", pale="#fff9ec", sand="#e5b179", sea="#67ada3";
const p=(d,c='none',w=1.6)=>`<path d="${d}" fill="${c}" stroke-width="${w}"/>`;
const b=(x,y,w,h,c,r=0,z=1.6)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}" stroke-width="${z}"/>`;
const o=(x,y,r,c,w=1.6)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke-width="${w}"/>`;
const g=(x,y,inside,s=1,a=0)=>`<g transform="translate(${x} ${y}) scale(${s}) rotate(${a})">${inside}</g>`;
const each=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
function box(x,y,w,h,c=sand){
 return g(x,y,b(0,0,w,h,c)+p(`M${w*.72} 0v${h}H${w}V0Z`,'#a8724b')+b(w*.24,0,w*.14,h*.28,"#ffe1af",0,1)+b(5,h*.5,w*.3,h*.35,pale,0,.8)+each(5,i=>b(7+i*w*.04,h*.54,1+i%2,h*.17,ink,0,0))+p(`M${w*.82} ${h-6}v-9l-3 4m3 -4l3 4`,"none",1.3));
}
function conveyor(y){
 return g(0,y,b(-4,0,610,62,"#62847f")+b(-5,0,610,7,pale)+b(-5,9,610,20,"#adc8be")+each(26,i=>g(i*24,19,o(0,0,8,pale)+o(0,0,3,ink)))+b(-2,30,610,7,ink)+each(5,i=>g(43+i*135,37,b(0,0,18,44,"#96b7ac")+o(9,8,3,pale))));
}
function joint(r){return o(0,0,r,orange)+o(0,0,r*.75,ink)+o(0,0,r*.58,pale)+o(0,0,r*.36,"#b1c6c2")+o(0,0,r*.17,ink)+each(6,i=>g(0,0,o(0,-r*.665,1.15,pale,0),1,i*60));}
function robot(x,dy=0){
 return g(x,dy,
 p("M-218 202V160Q-207 116 -153 68Q-142 54 -111 54L-30 74Q9 74 6 89","none",8)+
 p("M-218 202V160Q-207 116 -153 68Q-142 54 -111 54L-30 74Q9 74 6 89","none",2).replace('fill','stroke="#829999" fill')+
 b(-237,185,84,45,ink,5)+b(-231,172,72,20,orange,4)+b(-227,165,64,8,pale,1)+
 p("M-219 155L-151 37Q-139 16 -116 30L-103 46L-176 166Z",orange)+
 p("M-207 148L-148 45L-138 39L-199 151Z","#ffa17d",0)+
 p("M-188 147L-140 72","none",3)+g(-195,143,joint(28))+
 p("M-126 28L-99 26L-4 61L5 89L-27 91L-136 68Z",orange)+
 p("M-118 35L-101 33L-14 65L-22 69Z","#ffb096",0)+
 p("M-94 56L-34 77",ink,4)+g(-127,47,joint(29))+
 g(-95,36,b(0,0,22,10,pale,1,1)+each(4,i=>b(3+i*4,2,2,6,ink,0,0)),1,20)+
 b(-19,79,38,22,orange,4)+b(-17,97,34,8,pale,2)+b(-14,105,28,10,ink,1)+
 g(0,76,joint(20)));
}
const marks=p("M-35 121l-12 -6m9 15h-14m89 -8l13 -8m-9 18h15","none",2.6);
const grip=b(-24,111,48,12,"#a5bab6",2)+b(-7,114,14,6,ink,1)+p("M-24 121h8v17l5 3v8l-13-6ZM24 121h-8v17l-5 3v8l13-6Z",ink);
const bottle=(c)=>p("M-8 0h16v9q6 2 6 10v22q0 4-4 4h-20q-4 0-4-4v-22q0-8 6-10Z",c)+b(-9,-5,18,9,ink,2)+b(-14,19,28,17,pale)+o(0,27,4,orange,1)+p("M-10 14v3","none",1);
function pack(){
 return g(327, -19,robot(0)+g(0,125,bottle(sea))+grip+marks)+g(326,169,
 b(-64,-5,121,47,"#a96f45")+
 p("M-64 -5h121l15 -14H-52Z",sand)+
 g(-38,-6,bottle("#ecad52"),.83,-13)+g(33,-4,box(-17,-6,37,38,"#83b6b5"),.95,9)+
 b(-62,10,118,35,sand)+p("M-62 10l-26 -14h-16l16 24h26ZM56 10l19 -16h19L83 16H56Z","#f4ca8d")+
 p("M27 10h30v35H27Z","#bd8255")+p("M-62 10h89l-11 17h-95Z","#f3c487")+
 b(-35,31,30,14,pale,0,1)+each(8,i=>b(-32+i*3,33,1+i%2,9,ink,0,0)));
}
function stack(){
 return robot(347,-16)+g(347,95,b(-34,0,68,6,pale,1)+each(3,i=>g(i*27-27,6,p("M-2 0h4l5 6h-14Z",ink)))+box(-41,12,82,32)+p("M-50 21l-11 -5m11 13h-13m115-7l11 -6m-11 13h14","none",2))+
 g(271,149,b(-5,49,190,16,sand)+each(3,i=>b(10+i*65,53,32,8,ink))+box(0,18,62,31)+box(62,18,54,31)+box(116,18,64,31)+box(85,-6,55,24)+box(140,-12,40,30));
}
function factory(bg,art){
 return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="516" viewBox="0 -14 600 258" stroke="${ink}" stroke-linejoin="round" stroke-linecap="round">
 <defs><pattern id="dot" width="4" height="4" patternUnits="userSpaceOnUse"><circle stroke="none" fill="#42716a" r=".65" cx="1" cy="2"/></pattern></defs>
 ${b(-1,-15,602,260,bg,0,0)}
 ${o(326,144,121,pale,0)}
 <g opacity=".25">${o(385,132,114,"url(#dot)",0)}</g>
 <g opacity=".32" stroke="#38665f">${each(5,i=>g(34+123*i,25,p("M0 0v177M-7 0h14M-61 9H60M-61 54H60M-61 99H60M0 54L60 9","none",1.3)))}
 ${each(2,i=>g(74+444*i,0,p("M0 0v51M-17 65l11-14h12L17 65Z",pale)+b(-19,65,38,4,pale,2)))}
 ${each(4,i=>box(440+i*51,148,49,34,"#cad4c4")+box(440+i*51,114,49,34,"#cad4c4"))}
 ${b(-1,181,602,24,"#779f94")}</g>
 ${conveyor(214)}${art}
 </svg>`;
}
function mail(offer){
 const lines=each(5,i=>p("M-45 "+(-18+i*10)+"h"+(i===4?41:90),ink,2.4));
 const icon=g(0,0,b(-91,-41,182,113,"#e26840",6)+p("M-91 -39L-9 -94Q0 -100 8 -94L91 -39L0 28Z",orange)+
   g(-3,-27,b(-59,-62,118,129,pale,3)+b(-45,-47,34,14,sea,2)+lines,1,offer?6:-7)+
   p("M-91 -39L-2 15L91 -39V70H-91Z","#ff9562")+p("M-91 70L-7 4Q0 0 7 4L91 70Z",orange)+
   g(78,48,o(3,4,32,ink)+o(0,0,32,"#bce4c8")+p("M-14 0l10 10L15 -11","none",6)));
 const planes=g(78,15,p("M0 27L107 0L55 60L45 39L28 49L27 33Z",pale)+p("M27 33L107 0L45 39L28 49Z","#f1b58a")+p("M28 49L38 35L107 0Z",orange));
 const air=p("M-8 138C80 150 11 57 89 60M403 98C430 104 491 125 503 86C519 29 451 63 471 96S586 99 621 4","none",2).replace('fill','stroke-dasharray="6 6" fill');
 const stars=[[36,23],[537,161],[181,120],[420,19],[369,5],[148,168],[25,170],[556,42]].map(([x,y],i)=>g(x,y,p("M0 -10Q0 0 10 0Q0 0 0 10Q0 0 -10 0Q0 0 0 -10Z",i%2?orange:pale),.75+i%3*.3)).join("");
 return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="446" viewBox="0 -19 600 223" stroke="${ink}" stroke-linejoin="round" stroke-linecap="round">${b(-1,-20,602,225,offer?"#f8d7b3":"#bcded7",0,0)}${o(300,94,101,pale,0)}${air+stars+planes}${g(299,103,icon,.97,offer?4:-3)}</svg>`;
}
const art = {
 welcome:mail(false),offer:mail(true),
 research:factory("#d2ddeb",robot(323,-9)+g(323,-9,grip+marks)+g(355,154,p("M30 21l38 29","none",17)+p("M35 26l32 24","none",10).replace('fill','stroke="#ff6333" fill')+o(0,0,39,ink)+o(0,0,34,"#d4f1ea")+g(0,0,joint(23))+p("M-26 -10q4-10 15-16","none",4).replace('fill','stroke="white" fill'))),
 picking:factory("#c9dcf4",robot(314,-9)+g(314,-9,p("M0 141Q-65 151 -44 177L-32 184H38Q69 151 0 141Z","#497989")+grip+marks)+g(256,166,b(0,0,120,48,"#ebb634",3)+b(-4,0,128,9,"#ffcd4d",2)+b(38,17,44,21,pale)+each(10,i=>b(42+i*3.5,20,1+i%2,14,ink,0,0)))+each(3,i=>g(435,27+i*69,box(0,0,63,48)+box(65,0,62,48)+b(-10,49,195,10,sea)))+b(425,0,9,214,ink)),

 packing:factory("#c6ded4",box(-24,168,72,46)+box(466,173,84,41)+box(552,156,79,58)+pack()),
 stacking:factory("#f8d7b3",box(-20,157,82,57)+box(495,163,78,51)+box(573,169,68,45)+stack()),
};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
 const page=await browser.newPage({viewport:{width:1200,height:516}});
 for (const [name,svg] of Object.entries(art)){
  await page.setContent('<style>body{margin:0}</style>'+svg);
  await page.locator('svg').screenshot({path:dir+"/"+name+".png"});
 }
}finally{await browser.close()}
