// Mise à jour automatique de index.html depuis euro-millions.com (pages /results/JJ-MM-AAAA).
// Ne modifie rien si une page a un format inattendu.
const fs=require('fs');
const html=fs.readFileSync('index.html','utf8');
const m=html.match(/const RAW=`([\s\S]*?)`;/);
if(!m)throw new Error('RAW introuvable');
let lines=m[1].trim().split('\n');
const last=lines[lines.length-1].slice(0,10);
async function page(date){
  const [y,mo,d]=date.split('-');
  const url=`https://www.euro-millions.com/results/${d}-${mo}-${y}`;
  if(global.fetchMock){const r=await global.fetchMock(url);if(r.status===404)return null;return r.text()}
  const {spawnSync}=require('child_process');
  const r=spawnSync('curl',['-sS','-m','40','-A','Mozilla/5.0','-w','\n%{http_code}',url],{encoding:'utf8',maxBuffer:20e6});
  if(r.status!==0)throw new Error(`${date} -> curl : ${r.stderr.trim()}`);
  const i=r.stdout.lastIndexOf('\n');const code=r.stdout.slice(i+1).trim();
  if(code==='404')return null;
  if(code!=='200')throw new Error(`${date} -> HTTP ${code}`);
  return r.stdout.slice(0,i);
}
function parse(date,h){
  const ul=h.match(/<ul class="balls" id="ballsAscending">([\s\S]*?)<\/ul>/);
  if(!ul)throw new Error(`${date} : bloc des numéros introuvable`);
  const nums=[...ul[1].matchAll(/<li class="resultBall ball">\s*(\d+)\s*<\/li>/g)].map(x=>+x[1]);
  const stars=[...ul[1].matchAll(/<li class="resultBall lucky-star">\s*(\d+)\s*<\/li>/g)].map(x=>+x[1]);
  if(nums.length!==5||stars.length!==2||nums.some(n=>n<1||n>50)||stars.some(s=>s<1||s>12))throw new Error(`${date} : numéros invalides ${nums}|${stars}`);
  nums.sort((a,b)=>a-b);stars.sort((a,b)=>a-b);
  // le jour affiché doit correspondre à la date demandée
  const hd=h.match(/<div class="h3"[^>]*>\s*([A-Za-z]+) (\d+)<sup>[a-z]+<\/sup> ([A-Za-z]+) (\d{4})/);
  if(hd){const t=new Date(`${hd[2]} ${hd[3]} ${hd[4]} 12:00:00 UTC`).toISOString().slice(0,10);if(t!==date)throw new Error(`${date} : page d'un autre jour (${t})`)}
  let l=`${date} ${nums.join(' ')} | ${stars.join(' ')}`;
  const jp=h.match(/Jackpot:\s*<div class="title2"[^>]*>\s*&euro;([\d,]+)\s*<\/div>/);
  const tb=h.match(/<tbody>([\s\S]*?)<\/tr>/);
  if(jp&&tb){const won=!/Rollover/i.test(tb[1]);l+=` | ${jp[1].replace(/,/g,'')} ${won?'G':'R'}`}
  return l;
}
(async()=>{
  const added=[];
  const d=new Date(last+'T12:00:00Z');
  const today=new Date();
  for(;;){
    d.setUTCDate(d.getUTCDate()+1);
    if(d>today)break;
    if(![2,5].includes(d.getUTCDay()))continue;
    const date=d.toISOString().slice(0,10);
    const h=await page(date);
    if(h===null){console.log(date,': pas encore publié');break}
    const l=parse(date,h);added.push(l);console.log('Ajout :',l);
  }
  if(!added.length){console.log('Rien de nouveau (dernier :',last+')');return}
  lines=lines.concat(added);
  const newest=lines[lines.length-1].slice(0,10);
  const c=new Date(newest+'T12:00:00Z');c.setUTCMonth(c.getUTCMonth()-24);
  const lim=c.toISOString().slice(0,10);
  lines=lines.filter(l=>l.slice(0,10)>lim);
  const nd=new Date(newest+'T12:00:00Z');do{nd.setUTCDate(nd.getUTCDate()+1)}while(![2,5].includes(nd.getUTCDay()));
  const nextDate=nd.toISOString().slice(0,10);
  let out=html.replace(/const RAW=`[\s\S]*?`;/,()=>'const RAW=`'+lines.join('\n')+'`;');
  out=out.replace(/const NEXT=\{date:'[^']*',jp:\d+/,`const NEXT={date:'${nextDate}',jp:0`);
  fs.writeFileSync('index.html',out);
  console.log("Mis à jour jusqu'au",newest,'| prochain',nextDate);
})().catch(e=>{console.error('ERREUR :',e.message);process.exit(1)});
