{
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const localISO=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=new Date(),todayISO=localISO(today);
const fr=s=>new Date(s.slice(0,10)+'T12:00').toLocaleDateString('fr-FR',{weekday:'short',day:'numeric',month:'short'});
const pace=(min,km)=>{const s=Math.round(min*60/km);return Math.floor(s/60)+':'+pad(s%60)};

// --- config & live data from intervals.icu (key stays in this phone's storage) ---
const KS='icu-cfg',KC='icu-cache';
const get=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};
const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
async function api(path,c){const r=await fetch('https://intervals.icu/api/v1/athlete/'+encodeURIComponent(c.id)+path,{headers:{Authorization:'Basic '+btoa('API_KEY:'+c.key)}});if(!r.ok)throw new Error(r.status===401?'Clé refusée par intervals.icu : vérifie qu\'elle est collée en entier, sans espace.':r.status===403||r.status===404?'ID athlète inconnu (format i123456).':'intervals.icu a répondu '+r.status);return r.json()}
const r1=(x,n=1)=>x==null?null:Math.round(x*10**n)/10**n;
async function load(c){
 const o=new Date(today);o.setDate(o.getDate()-41);const q='?oldest='+localISO(o)+'&newest='+todayISO;
 const [w,a,pc]=await Promise.all([api('/wellness'+q,c),api('/activities'+q,c),api('/pace-curves.json?type=Run&curves=90d',c).catch(()=>null)]);
 const best={};if(pc&&pc.list&&pc.list[0]){const l=pc.list[0];l.distance.forEach((d,i)=>{const k=Math.round(d);if([400,1000,2000,3000,5000,10000].includes(k))best[k]=l.values[i]})}
 return{pulled:new Date().toISOString(),best,
  wellness:w.map(x=>({d:x.id,hrv:x.hrv,rhr:x.restingHR,sleepH:x.sleepSecs?r1(x.sleepSecs/3600):null,sleepScore:x.sleepScore,ctl:r1(x.ctl),atl:r1(x.atl),vo2:x.vo2max,steps:x.steps})),
  activities:a.map(x=>({d:x.start_date_local,type:x.type,name:x.name,km:r1((x.distance||0)/1000,2),min:r1((x.moving_time||0)/60),load:x.icu_training_load,hr:r1(x.average_heartrate,0),dplus:r1(x.total_elevation_gain,0),device:x.device_name,laps:x.icu_lap_count,iv:x.interval_summary})).sort((p,q)=>p.d<q.d?-1:1)}
}

// --- strength log, kept on this phone ---
const PK='ppl-log';const ppl=get(PK)||{};
document.querySelectorAll('.ppl button').forEach(b=>{b.setAttribute('aria-pressed',ppl[todayISO]===b.dataset.p);b.onclick=()=>{ppl[todayISO]=ppl[todayISO]===b.dataset.p?undefined:b.dataset.p;put(PK,ppl);document.querySelectorAll('.ppl button').forEach(x=>x.setAttribute('aria-pressed',ppl[todayISO]===x.dataset.p))}});

let ctx=()=>'';
function render(D){
 $('setup').querySelector('#setupMsg').textContent='Connecté à intervals.icu ('+(get(KS)||{}).id+'). Ta clé reste sur ce téléphone.';
 const W=D.wellness.filter(x=>x.hrv!=null||x.rhr!=null||x.sleepH!=null), A=D.activities;
 if(!W.length){$('headline').textContent='Pas encore de données de récupération';return}

const last=k=>{for(let i=W.length-1;i>=0;i--)if(W[i][k]!=null)return W[i];return null};
const stats=k=>{const v=W.map(x=>x[k]).filter(x=>x!=null);const m=v.reduce((a,b)=>a+b,0)/v.length;const sd=Math.sqrt(v.reduce((a,b)=>a+(b-m)**2,0)/v.length);return{m,sd}};
const hS=stats('hrv'),rS=stats('rhr'),sS=stats('sleepH');
const lh=last('hrv'),lr=last('rhr'),ls=last('sleepH'),ll=last('ctl');

// status: HRV vs normal range, plus sleep
let st;{const z=(lh.hrv-hS.m)/hS.sd,rz=(lr.rhr-rS.m)/rS.sd;
 st=z<-1||rz>1.2?['bad','Récupération basse','HRV ou FC au repos hors de ta normale']:z<-0.5||ls.sleepH<6?['warn','Récupération moyenne','à surveiller']:['ok','Bien récupéré','HRV dans ou au-dessus de ta normale']}
const col={ok:'var(--ok)',warn:'var(--warn)',bad:'var(--bad)'};
$('date').textContent=today.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
$('headline').textContent=st[0]==='ok'?'Feu vert : HRV à '+lh.hrv+' ms, au-dessus de ta moyenne.':st[0]==='warn'?'Journée à doser : HRV à '+lh.hrv+' ms.':'Lève le pied : HRV à '+lh.hrv+' ms.';
$('status').querySelector('.dot').style.background=col[st[0]];$('status').querySelector('span').textContent=st[1];
const facts=[[lh.hrv+'<small style="font-size:16px"> ms</small>','HRV cette nuit (moy. '+Math.round(hS.m)+')'],[ls.sleepH.toFixed(1).replace('.',',')+'<small style="font-size:16px"> h</small>','sommeil (score '+(ls.sleepScore??'—')+')'],[lr.rhr+'<small style="font-size:16px"> bpm</small>','FC au repos (moy. '+Math.round(rS.m)+')']];
$('facts').innerHTML=facts.map(f=>'<div class="fact"><b>'+f[0]+'</b><span>'+esc(f[1])+'</span></div>').join('');
$('pulled').textContent='Données du '+new Date(D.pulled).toLocaleString('fr-FR',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})+' · Garmin Forerunner 255 via intervals.icu';
$('hrvBig').innerHTML=lh.hrv+' <small>ms · normale '+Math.round(hS.m-hS.sd)+'–'+Math.round(hS.m+hS.sd)+'</small>';
$('sleepBig').innerHTML=ls.sleepH.toFixed(1).replace('.',',')+' h <small>· moyenne '+sS.m.toFixed(1).replace('.',',')+' h</small>';
$('rhrBig').innerHTML=lr.rhr+' bpm <small>· moyenne '+Math.round(rS.m)+'</small>';
$('loadBig').innerHTML=Math.round(ll.ctl)+' <small>forme · fatigue '+Math.round(ll.atl)+'</small>';

// charts
const NS='http://www.w3.org/2000/svg';
function chart(id,series,opt){
 const svg=$(id),tip=$(id.replace('Chart','Tip'));
 const draw=()=>{const w=svg.clientWidth,h=170,p=22;svg.setAttribute('viewBox','0 0 '+w+' '+h);
  const pts=W.map((x,i)=>i);const all=series.flatMap(s=>W.map(x=>x[s.k]).filter(v=>v!=null));
  let lo=Math.min(...all),hi=Math.max(...all);if(opt.band){lo=Math.min(lo,opt.band.m-opt.band.sd);hi=Math.max(hi,opt.band.m+opt.band.sd)}if(opt.zero)lo=0;
  const X=i=>p+i*(w-2*p)/(W.length-1),Y=v=>h-p-(v-lo)/(hi-lo||1)*(h-2*p);
  let s='';
  if(opt.band)s+='<rect x="'+p+'" width="'+(w-2*p)+'" y="'+Y(opt.band.m+opt.band.sd)+'" height="'+(Y(opt.band.m-opt.band.sd)-Y(opt.band.m+opt.band.sd))+'" fill="currentColor" opacity=".09"/>';
  for(const se of series){
   if(se.bar){const bw=Math.max(3,(w-2*p)/W.length-3);W.forEach((x,i)=>{if(x[se.k]!=null)s+='<rect x="'+(X(i)-bw/2)+'" y="'+Y(x[se.k])+'" width="'+bw+'" height="'+(Y(lo)-Y(x[se.k]))+'" rx="2" fill="'+(x[se.k]<6?'var(--acc)':se.c)+'"/>'})}
   else{const d=W.map((x,i)=>x[se.k]==null?null:[X(i),Y(x[se.k])]).filter(Boolean).map((q,j)=>(j?'L':'M')+q[0].toFixed(1)+','+q[1].toFixed(1)).join('');s+='<path d="'+d+'" fill="none" stroke="'+se.c+'" stroke-width="2.5" stroke-linejoin="round"/>';
    const lx=W.length-1;if(W[lx][se.k]!=null)s+='<circle cx="'+X(lx)+'" cy="'+Y(W[lx][se.k])+'" r="4.5" fill="'+se.c+'"/>'}
  }
  s+='<text x="'+p+'" y="'+(h-4)+'" font-size="12" fill="currentColor" opacity=".6">'+esc(fr(W[0].d))+'</text><text x="'+(w-p)+'" y="'+(h-4)+'" font-size="12" text-anchor="end" fill="currentColor" opacity=".6">'+esc(fr(W[W.length-1].d))+'</text>';
  s+='<line id="'+id+'X" y1="'+p+'" y2="'+(h-p)+'" stroke="currentColor" opacity="0" />';
  svg.innerHTML=s;svg._X=X;svg._p=p;svg._w=w};
 svg._ro&&svg._ro.disconnect();const ro=new ResizeObserver(draw);ro.observe(svg);svg._ro=ro;
 const move=e=>{const r=svg.getBoundingClientRect(),x=e.clientX-r.left;const i=Math.max(0,Math.min(W.length-1,Math.round((x-svg._p)/((svg._w-2*svg._p)/(W.length-1)))));
  const l=$(id+'X');if(l){l.setAttribute('x1',svg._X(i));l.setAttribute('x2',svg._X(i));l.setAttribute('opacity','.35')}
  tip.textContent=fr(W[i].d)+' · '+series.map(se=>se.label+' '+(W[i][se.k]??'—')+(se.u||'')).join(' · ')};
 svg.onpointermove=move;svg.onpointerdown=move;
}
chart('hrvChart',[{k:'hrv',c:'var(--band2)',label:'HRV',u:' ms'}],{band:hS});
chart('sleepChart',[{k:'sleepH',c:'var(--band2)',label:'Sommeil',u:' h',bar:1}],{zero:1});
chart('rhrChart',[{k:'rhr',c:'var(--band2)',label:'FC repos',u:' bpm'}],{band:rS});
chart('loadChart',[{k:'ctl',c:'var(--band2)',label:'Forme',u:''},{k:'atl',c:'var(--acc)',label:'Fatigue',u:''}],{zero:1});

// activities
const ra=[...A].reverse(),maxKm=Math.max(1,...A.map(a=>a.km));
const isIv=a=>a.type==='Run'&&a.laps>=5; // many laps = interval session
$('acts').innerHTML=ra.map(a=>'<div class="act"><b>'+esc(fr(a.d))+'</b><div><div class="bar'+(a.type==='Run'?(isIv(a)?' iv':''):' ski')+'" style="width:'+(a.km/maxKm*100)+'%"></div><div class="n">'+esc(isIv(a)?'Fractionné':a.type==='Run'?'Course':a.type==='AlpineSki'?'Ski alpin':a.type)+' · '+esc(a.km)+' km'+(a.type==='Run'?' · '+pace(a.min,a.km)+'/km':'')+'</div></div><span>'+Math.round(a.min)+' min</span><span class="hr n">'+esc(a.hr)+' bpm</span></div>').join('');
const monday=d=>{const x=new Date(d.slice(0,10)+'T12:00');x.setDate(x.getDate()-((x.getDay()+6)%7));return localISO(x)};
const wk={};A.filter(a=>a.type==='Run').forEach(a=>{const m=monday(a.d);wk[m]=wk[m]||{km:0,n:0};wk[m].km+=a.km;wk[m].n++});
$('weeks').innerHTML=Object.entries(wk).sort().slice(-4).map(([m,v])=>'<div class="wk"><span class="src">Semaine du '+esc(fr(m))+'</span><b>'+v.km.toFixed(1).replace('.',',')+' km</b><span class="src">'+v.n+' sortie'+(v.n>1?'s':'')+'</span></div>').join('');

// goals
const days=d=>Math.ceil((new Date(d+'T12:00')-new Date(todayISO+'T12:00'))/864e5);
const D10='2027-02-19',DMB='2027-06-25'; // shortcut: estimated dates, set real race dates once known
$('d10').innerHTML=days(D10)+' <small>jours</small>';$('dmb').innerHTML=days(DMB)+' <small>jours</small>';
const B=D.best||{},target=240,perKm=d=>B[d]/(d/1000);
const rows=[['Objectif sub 40',target,'var(--acc)']].concat([['400','Meilleur 400 m'],['1000','Meilleur 1 km'],['5000','Meilleur 5 km']].filter(r=>B[r[0]]).map(r=>[r[1],perKm(r[0]),'var(--band2)']));
const pred=B['1000']?Math.round(B['1000']*Math.pow(10,1.06)/60):null; // Riegel from best 1 km
$('gap').innerHTML=!B['1000']?'':'<h3 style="font-size:22px">Allure au km</h3>'+rows.map(r=>'<div class="r"><span>'+esc(r[0])+'</span><div class="t"><i style="width:'+Math.min(100,target/r[1]*100)+'%;background:'+r[2]+'"></i></div><b>'+Math.floor(r[1]/60)+':'+pad(Math.round(r[1]%60))+'</b></div>').join('')+'<p class="muted" style="font-size:15px">Meilleurs efforts relevés par intervals.icu sur 90 jours, fractionnés compris. Ton meilleur 1 km ('+Math.floor(B['1000']/60)+':'+pad(B['1000']%60)+') projette environ '+pred+' min sur 10 km : le sub 40 demande encore un gros saut. Un test à fond sur 5 km dira si février est réaliste.</p>';
const ph=[['Vitesse 10 km','2026-12-21',D10,'var(--acc)'],['Récup + base trail','2027-02-20','2027-03-31','#7fb3bd'],['Volume + D+','2027-04-01','2027-06-07','var(--band2)'],['Affûtage','2027-06-08',DMB,'var(--band)']];
const t0=new Date(ph[0][1]),t1=new Date(DMB),span=t1-t0;
$('phases').innerHTML=ph.map(p=>'<div style="flex:'+(new Date(p[2])-new Date(p[1]))+';background:'+p[3]+'" title="'+esc(p[0])+'">'+esc(p[0])+'</div>').join('');
$('now').innerHTML='<i style="left:'+Math.max(0,(today-t0)/span*100)+'%"></i><span style="left:'+Math.max(0,(today-t0)/span*100)+'%">aujourd\'hui</span>';



const PK='ppl-log';let ppl={};try{ppl=JSON.parse(localStorage.getItem(PK)||'{}')}catch(e){} // shortcut: per-browser only, move to watch-recorded strength activities
document.querySelectorAll('.ppl button').forEach(b=>{b.setAttribute('aria-pressed',ppl[todayISO]===b.dataset.p);b.onclick=()=>{ppl[todayISO]=ppl[todayISO]===b.dataset.p?undefined:b.dataset.p;try{localStorage.setItem(PK,JSON.stringify(ppl))}catch(e){}document.querySelectorAll('.ppl button').forEach(x=>x.setAttribute('aria-pressed',ppl[todayISO]===x.dataset.p))}});

// coach context
ctx=()=>'Tu es mon coach d\'endurance et de musculation. Réponds en français, tutoiement, concret et bref.\n'+
'Objectifs : 10 km en moins de 40 min vers le 19 février 2027 (date estimée), puis le 90 km du Mont-Blanc fin juin 2027 (~6000 m D+). Il veut aussi être musclé et esthétique (hypertrophie, haut du corps et gainage) via Push/Pull/Legs à la maison. Matériel UNIQUEMENT : 2 haltères de 12 kg, un kettlebell, des élastiques, une barre de traction. Avec des charges légères, programme des séries proches de l\'échec, tempo lent, unilatéral, tractions lestées ou non. Il fait déjà du fractionné (beaucoup de tours = fractionné). Montre : Garmin Forerunner 255.\n'+
'Règles : jamais deux séances intenses de suite ; si HRV sous sa normale ou FC repos au-dessus, ou sommeil < 6 h, séance facile ou repos ; Legs jamais la veille d\'un fractionné ; 80 % du volume en facile. Sois honnête si l\'objectif semble trop ambitieux. Pas de diagnostic médical : douleur qui dure → kiné.\n'+
'Zones FC : seuil '+183+' bpm, FC max 202.\n'+
'Aujourd\'hui : '+todayISO+'. Normale HRV '+Math.round(hS.m)+' ± '+Math.round(hS.sd)+' ms, FC repos moyenne '+Math.round(rS.m)+'.\n'+
'Récupération (14 derniers jours, JSON) : '+JSON.stringify(W.slice(-14))+'\n'+
'Activités (4 semaines, JSON ; iv = blocs détectés, durée et FC) : '+JSON.stringify(A.map(a=>({d:a.d,type:isIv(a)?'Fractionné':a.type,km:a.km,min:a.min,hr:a.hr,dplus:a.dplus,load:a.load,iv:a.iv})))+'\n'+
'Meilleurs efforts course 90 j (secondes) : '+JSON.stringify(B)+'\n'+
'Muscu déclarée (date → séance) : '+JSON.stringify(ppl)+'. Aucune séance de muscu n\'est enregistrée sur la montre.\n';


 // coach card: rule-based hint, Claude does the real plan
 const body=$('coachBody');body.innerHTML='';const h=document.createElement('h3');
 h.textContent=st[0]==='bad'?'Repos ou footing très facile':st[0]==='warn'?'Plutôt facile aujourd\'hui':'Feu vert pour une séance de qualité';
 const p=document.createElement('p');p.className='why';p.textContent=st[2]+'. Demande le détail à Claude : il voit tes séances, ta charge et ta muscu.';body.append(h,p);
}

// --- hand-off to Claude: copy prompt, open Claude ---
async function handoff(text,msgEl){
 try{await navigator.clipboard.writeText(text);msgEl.textContent='Copié. Dans Claude, colle puis envoie.'}
 catch(e){msgEl.textContent='Copie impossible ici : sélectionne le texte dans Réglages.';return}
 location.href='https://claude.ai/new';
}
$('askPlan').onclick=()=>handoff(ctx()+'\nPropose LA séance du jour (course : fractionné, seuil, footing, sortie longue ; muscu : Push, Pull ou Legs avec mon matériel ; ou repos). Donne la durée, les étapes avec allures min/km ou FC, ou séries × reps et tempo, et 2 phrases de pourquoi qui citent mes chiffres.',$('copyMsg'));
$('ask').addEventListener('submit',e=>{e.preventDefault();const q=$('q').value.trim();if(!q)return;handoff(ctx()+'\nMa question : '+q,$('askMsg'))});

// --- settings ---
$('cfg').addEventListener('submit',async e=>{e.preventDefault();const c={id:$('aid').value.replace(/\s/g,'').toLowerCase(),key:$('akey').value.replace(/\s/g,'')};$('setupMsg').textContent='Connexion…';
 try{const D=await load(c);put(KS,c);put(KC,D);$('akey').value='';render(D);scrollTo(0,0)}catch(err){$('setupMsg').textContent=err.message}});
$('wipe').onclick=()=>{['icu-cfg','icu-cache',PK].forEach(k=>{try{localStorage.removeItem(k)}catch(e){}});location.reload()};

// --- boot: cached data first, then live ---
(async()=>{
 const c=get(KS),cache=get(KC);
 if(cache)render(cache);
 if(!c){$('headline').textContent='Connecte intervals.icu pour commencer';$('coachBody').textContent='';$('setup').scrollIntoView();return}
 $('aid').value=c.id;
 try{const D=await load(c);put(KC,D);render(D)}
 catch(err){$('pulled').textContent=(cache?'Hors ligne, données du '+new Date(cache.pulled).toLocaleString('fr-FR')+'. ':'')+err.message}
})();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
}
