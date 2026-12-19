{
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const localISO=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const addDays=(iso,n)=>{const d=new Date(iso+'T12:00');d.setDate(d.getDate()+n);return localISO(d)};
const today=new Date(),todayISO=localISO(today);
const fr=(s,o={weekday:'short',day:'numeric',month:'short'})=>new Date(s.slice(0,10)+'T12:00').toLocaleDateString('fr-FR',o);
const pace=(min,km)=>{const s=Math.round(min*60/km);return Math.floor(s/60)+':'+pad(s%60)};
const r1=(x,n=1)=>x==null?null:Math.round(x*10**n)/10**n;
const get=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};
const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const KS='icu-cfg',KC='icu-cache2';
const GOALS={d10:'2027-02-19',dmb:'2027-06-25'}; // shortcut: estimated race dates, set the real ones once known

// ---------- intervals.icu (key stays in this phone's storage) ----------
const api=(path,c,opt)=>req('/athlete/'+encodeURIComponent(c.id)+path,c,opt);
async function req(path,c,opt={}){
 const r=await fetch('https://intervals.icu/api/v1'+path,{...opt,headers:{Authorization:'Basic '+btoa('API_KEY:'+c.key),...(opt.body?{'Content-Type':'application/json'}:{})}});
 if(!r.ok)throw new Error(r.status===401?'Clé refusée par intervals.icu : vérifie qu\'elle est collée en entier, sans espace.':r.status===403||r.status===404?'ID athlète inconnu (format i123456).':'intervals.icu a répondu '+r.status);
 return r.status===204?null:r.json();
}
const mapAct=x=>({reps:x.reps,id:x.id,d:x.start_date_local,type:x.type,name:x.name,km:r1((x.distance||0)/1000,2),min:r1((x.moving_time||0)/60),load:x.icu_training_load,hr:r1(x.average_heartrate,0),dplus:r1(x.total_elevation_gain,0),laps:x.icu_lap_count,iv:x.interval_summary,note:x.description});
const mapEv=x=>({id:x.id,d:x.start_date_local,cat:x.category,type:x.type,name:x.name,desc:x.description,min:x.moving_time?Math.round(x.moving_time/60):null});
async function load(c){
 const from=addDays(todayISO,-41),q='?oldest='+from+'&newest='+todayISO;
 const [w,a,e,pc]=await Promise.all([api('/wellness'+q,c),api('/activities'+q,c),api('/events?oldest='+from+'&newest='+addDays(todayISO,120),c),api('/pace-curves.json?type=Run&curves=90d',c).catch(()=>null)]);
 // interval sessions: their average pace hides the reps, so fetch each rep's pace
 const recent=a.filter(x=>x.type==='Run'&&x.icu_lap_count>=5&&x.start_date_local>=addDays(todayISO,-28));
 await Promise.all(recent.map(async x=>{try{const iv=await req('/activity/'+encodeURIComponent(x.id)+'/intervals',c);
  x.reps=(iv.icu_intervals||[]).filter(i=>i.type==='WORK'&&i.distance>=100&&i.moving_time>=20&&i.moving_time<=900).slice(0,20).map(i=>{const s=Math.round(i.moving_time/i.distance*1000);return Math.round(i.distance)+'m@'+Math.floor(s/60)+':'+pad(s%60)+'/km'+(i.average_heartrate?' '+Math.round(i.average_heartrate)+'bpm':'')})}catch(e){}}));
 const best={};if(pc&&pc.list&&pc.list[0]){const l=pc.list[0];l.distance.forEach((d,i)=>{const k=Math.round(d);if([400,1000,2000,3000,5000,10000].includes(k))best[k]=l.values[i]})}
 return{pulled:new Date().toISOString(),best,from,
  wellness:w.map(x=>({d:x.id,hrv:x.hrv,rhr:x.restingHR,sleepH:x.sleepSecs?r1(x.sleepSecs/3600):null,sleepScore:x.sleepScore,ctl:r1(x.ctl),atl:r1(x.atl)})),
  activities:a.map(mapAct).sort((p,q)=>p.d<q.d?-1:1),events:e.map(mapEv)};
}

// ---------- classification ----------
const kind=a=>a.type==='WeightTraining'?'gym':a.type==='Run'?(a.laps>=5?'iv':'run'):'other'; // many laps = interval session
const label=a=>({gym:a.name||'Muscu',iv:'Fractionné',run:'Course',other:a.type==='AlpineSki'?'Ski':a.type})[kind(a)];
const actLine=a=>kind(a)==='gym'?label(a)+' · '+Math.round(a.min)+' min':kind(a)==='other'?label(a)+' · '+Math.round(a.min)+' min':label(a)+' · '+a.km+' km · '+pace(a.min,a.km)+'/km · '+Math.round(a.min)+' min';

let D=null,cfg=get(KS),cal=new Date(today.getFullYear(),today.getMonth(),1),selDay=todayISO;
const extraActs={},extraEvs={};

// ---------- tabs ----------
function show(v){document.querySelectorAll('.view').forEach(s=>s.classList.toggle('on',s.id==='v-'+v));document.querySelectorAll('nav.tabs button').forEach(x=>x.dataset.v===v?x.setAttribute('aria-current','page'):x.removeAttribute('aria-current'));scrollTo(0,0);if(v==='cal')renderCal();if(v==='form'&&D)drawCharts()}
document.querySelectorAll('nav.tabs button').forEach(x=>x.onclick=()=>show(x.dataset.v));

// ---------- header + today ----------
let st=['ok','',''],S={};
function stats(W,k){const v=W.map(x=>x[k]).filter(x=>x!=null);if(!v.length)return{m:0,sd:1};const m=v.reduce((a,b)=>a+b,0)/v.length;return{m,sd:Math.sqrt(v.reduce((a,b)=>a+(b-m)**2,0)/v.length)||1}}
function render(){
 const W=D.wellness;const last=k=>{for(let i=W.length-1;i>=0;i--)if(W[i][k]!=null)return W[i];return null};
 S={h:stats(W,'hrv'),r:stats(W,'rhr'),s:stats(W,'sleepH'),lh:last('hrv'),lr:last('rhr'),ls:last('sleepH'),ll:last('ctl')};
 $('date').textContent=today.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});
 if(S.lh&&S.lr){const z=(S.lh.hrv-S.h.m)/S.h.sd,rz=(S.lr.rhr-S.r.m)/S.r.sd;
  st=z<-1||rz>1.2?['bad','Récupération basse','HRV ou FC au repos hors de ta normale']:z<-0.5||(S.ls&&S.ls.sleepH<6)?['warn','Récupération moyenne','Récupération à surveiller']:['ok','Bien récupéré','HRV dans ou au-dessus de ta normale'];
  $('headline').textContent=st[0]==='ok'?'Feu vert, HRV à '+S.lh.hrv+' ms':st[0]==='warn'?'Journée à doser, HRV à '+S.lh.hrv+' ms':'Lève le pied, HRV à '+S.lh.hrv+' ms';
  $('status').querySelector('.dot').style.background={ok:'var(--ok)',warn:'var(--warn)',bad:'var(--bad)'}[st[0]];$('status').querySelector('span').textContent=st[1];
  const f=[[S.lh.hrv,'ms','HRV (moy. '+Math.round(S.h.m)+')'],[S.ls?String(S.ls.sleepH).replace('.',','):'—','h','sommeil'],[S.lr.rhr,'bpm','FC repos (moy. '+Math.round(S.r.m)+')']];
  $('facts').innerHTML=f.map(x=>'<div class="fact"><b>'+esc(x[0])+'<small style="font-size:14px"> '+x[1]+'</small></b><span>'+esc(x[2])+'</span></div>').join('');
 }
 $('pulled').textContent='Mis à jour '+new Date(D.pulled).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})+' · Garmin via intervals.icu';
 renderToday();renderGoals();if($('v-cal').classList.contains('on'))renderCal();if($('v-form').classList.contains('on'))drawCharts();
}
function renderToday(){
 const evs=allEvs().filter(e=>e.d.slice(0,10)===todayISO&&e.cat!=='NOTE'),done=allActs().filter(a=>a.d.slice(0,10)===todayISO);
 const body=$('planBody');body.innerHTML='';
 if(evs.length)evs.forEach(e=>{const h=document.createElement('h3');h.textContent=e.name||e.type;const p=document.createElement('div');p.className='desc';p.textContent=e.desc||'';body.append(h,p)});
 else{const h=document.createElement('h3');h.textContent=st[0]==='bad'?'Repos ou footing très facile':st[0]==='warn'?'Rien de prévu, plutôt facile':'Rien de prévu au calendrier';const p=document.createElement('p');p.className='muted';p.style.margin='6px 0 0';p.textContent=st[2]+'. Demande ta séance au coach ci-dessous.';body.append(h,p)}
 if(done.length){const p=document.createElement('p');p.style.margin='10px 0 0';p.style.fontWeight='600';p.textContent='Fait : '+done.map(actLine).join(' · ');body.appendChild(p)}
}
function renderGoals(){
 const days=d=>Math.ceil((new Date(d+'T12:00')-new Date(todayISO+'T12:00'))/864e5);
 $('goals').innerHTML='<div class="goal a">10 km sub 40<b>J-'+days(GOALS.d10)+'</b></div><div class="goal b">90 km Mont-Blanc<b>J-'+days(GOALS.dmb)+'</b></div><div class="goal c">Muscu cette sem.<b>'+gymThisWeek()+'</b></div>';
}
const monday=iso=>{const x=new Date(iso.slice(0,10)+'T12:00');x.setDate(x.getDate()-((x.getDay()+6)%7));return localISO(x)};
const gymThisWeek=()=>allActs().filter(a=>kind(a)==='gym'&&monday(a.d)===monday(todayISO)).length;

// ---------- calendar ----------
const allActs=()=>{const m={};(D?D.activities:[]).forEach(a=>m[a.id]=a);Object.values(extraActs).forEach(a=>m[a.id]=a);return Object.values(m)};
const allEvs=()=>{const m={};(D?D.events:[]).forEach(e=>m[e.id]=e);Object.values(extraEvs).forEach(e=>m[e.id]=e);return Object.values(m)};
const fetched={};
async function ensureMonth(y,m){
 const k=y+'-'+m;if(fetched[k]||!cfg)return;fetched[k]=1;
 const a=localISO(new Date(y,m,1)),z=localISO(new Date(y,m+1,0));
 if(D&&a>=D.from&&z<=addDays(todayISO,120)&&z<=todayISO)return;
 try{const [acts,evs]=await Promise.all([api('/activities?oldest='+a+'&newest='+z,cfg),api('/events?oldest='+a+'&newest='+z,cfg)]);acts.map(mapAct).forEach(x=>extraActs[x.id]=x);evs.map(mapEv).forEach(x=>extraEvs[x.id]=x);renderCal()}catch(e){fetched[k]=0}
}
function renderCal(){
 const y=cal.getFullYear(),m=cal.getMonth();ensureMonth(y,m);
 $('monthT').textContent=cal.toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
 const acts=allActs(),evs=allEvs().filter(e=>e.cat!=='NOTE');
 let s='';['L','M','M','J','V','S','D'].forEach(d=>s+='<div class="wd">'+d+'</div>');
 const start=new Date(y,m,1);start.setDate(1-((start.getDay()+6)%7));
 for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);const iso=localISO(d);if(i>=35&&d.getMonth()!==m)break;
  const da=acts.filter(a=>a.d.slice(0,10)===iso),de=evs.filter(e=>e.d.slice(0,10)===iso);
  s+='<button type="button" class="day'+(d.getMonth()!==m?' out':'')+(iso===todayISO?' today':'')+'" data-d="'+iso+'" aria-pressed="'+(iso===selDay)+'" aria-label="'+esc(fr(iso,{weekday:'long',day:'numeric',month:'long'}))+'"><span class="n">'+d.getDate()+'</span>'+
   da.map(a=>'<span class="pill '+kind(a)+'">'+esc(kind(a)==='gym'?label(a):kind(a)==='other'?label(a):Math.round(a.km)+' km')+'</span>').join('')+
   de.map(e=>'<span class="pill plan">'+esc(e.name||e.type)+'</span>').join('')+'</button>'}
 $('cal').innerHTML=s;
 $('cal').querySelectorAll('.day').forEach(x=>x.onclick=()=>{selDay=x.dataset.d;renderCal()});
 renderDay();
}
function renderDay(){
 $('dayT').textContent=fr(selDay,{weekday:'long',day:'numeric',month:'long'});
 const L=$('dayL');L.innerHTML='';
 const items=allActs().filter(a=>a.d.slice(0,10)===selDay).map(a=>['Fait · '+actLine(a),a.note||(a.iv?a.iv.join(' · '):'')]).concat(allEvs().filter(e=>e.d.slice(0,10)===selDay).map(e=>['Prévu · '+(e.name||e.type)+(e.min?' · '+e.min+' min':''),e.desc||'']));
 if(!items.length){const p=document.createElement('p');p.className='muted';p.style.margin='0';p.textContent='Rien ce jour-là.';L.appendChild(p)}
 items.forEach(([t,dsc])=>{const d=document.createElement('div');d.className='it';const b=document.createElement('b');b.textContent=t;d.appendChild(b);if(dsc){const p=document.createElement('p');p.textContent=dsc;d.appendChild(p)}L.appendChild(d)});
}
$('prevM').onclick=()=>{cal=new Date(cal.getFullYear(),cal.getMonth()-1,1);renderCal()};
$('nextM').onclick=()=>{cal=new Date(cal.getFullYear(),cal.getMonth()+1,1);renderCal()};

// ---------- charts ----------
function chart(id,W,series,opt){
 const svg=$(id),tip=$(id.replace('Chart','Tip'));
 const draw=()=>{const w=svg.clientWidth,h=150,p=18;if(!w)return;svg.setAttribute('viewBox','0 0 '+w+' '+h);
  const all=series.flatMap(s=>W.map(x=>x[s.k]).filter(v=>v!=null));if(!all.length)return;
  let lo=Math.min(...all),hi=Math.max(...all);if(opt.band){lo=Math.min(lo,opt.band.m-opt.band.sd);hi=Math.max(hi,opt.band.m+opt.band.sd)}if(opt.zero)lo=0;
  const X=i=>p+i*(w-2*p)/Math.max(1,W.length-1),Y=v=>h-p-(v-lo)/(hi-lo||1)*(h-2*p);let s='';
  if(opt.band)s+='<rect x="'+p+'" width="'+(w-2*p)+'" y="'+Y(opt.band.m+opt.band.sd)+'" height="'+(Y(opt.band.m-opt.band.sd)-Y(opt.band.m+opt.band.sd))+'" fill="currentColor" opacity=".09"/>';
  for(const se of series){
   if(se.bar){const bw=Math.max(3,(w-2*p)/W.length-3);W.forEach((x,i)=>{if(x[se.k]!=null)s+='<rect x="'+(X(i)-bw/2)+'" y="'+Y(x[se.k])+'" width="'+bw+'" height="'+(Y(lo)-Y(x[se.k]))+'" rx="2" fill="'+(x[se.k]<6?'var(--acc)':se.c)+'"/>'})}
   else{const d=W.map((x,i)=>x[se.k]==null?null:[X(i),Y(x[se.k])]).filter(Boolean).map((q,j)=>(j?'L':'M')+q[0].toFixed(1)+','+q[1].toFixed(1)).join('');s+='<path d="'+d+'" fill="none" stroke="'+se.c+'" stroke-width="2.5" stroke-linejoin="round"/>'}
  }
  s+='<line id="'+id+'X" y1="'+p+'" y2="'+(h-p)+'" stroke="currentColor" opacity="0"/>';svg.innerHTML=s;svg._X=X;svg._p=p;svg._w=w};
 svg._ro&&svg._ro.disconnect();const ro=new ResizeObserver(draw);ro.observe(svg);svg._ro=ro;draw();
 svg.onpointermove=svg.onpointerdown=e=>{const r=svg.getBoundingClientRect();const i=Math.max(0,Math.min(W.length-1,Math.round((e.clientX-r.left-svg._p)/((svg._w-2*svg._p)/Math.max(1,W.length-1)))));
  const l=$(id+'X');if(l){l.setAttribute('x1',svg._X(i));l.setAttribute('x2',svg._X(i));l.setAttribute('opacity','.35')}
  tip.textContent=fr(W[i].d)+' · '+series.map(se=>se.label+' '+(W[i][se.k]??'—')+(se.u||'')).join(' · ')};
}
function drawCharts(){
 const W=D.wellness;
 if(S.lh)$('hrvBig').innerHTML=S.lh.hrv+' <small>ms · normale '+Math.round(S.h.m-S.h.sd)+'–'+Math.round(S.h.m+S.h.sd)+'</small>';
 if(S.ls)$('sleepBig').innerHTML=String(S.ls.sleepH).replace('.',',')+' h <small>· moyenne '+S.s.m.toFixed(1).replace('.',',')+' h</small>';
 if(S.lr)$('rhrBig').innerHTML=S.lr.rhr+' bpm <small>· moyenne '+Math.round(S.r.m)+'</small>';
 if(S.ll)$('loadBig').innerHTML=Math.round(S.ll.ctl)+' <small>forme · fatigue '+Math.round(S.ll.atl)+'</small>';
 chart('hrvChart',W,[{k:'hrv',c:'var(--band2)',label:'HRV',u:' ms'}],{band:S.h});
 chart('sleepChart',W,[{k:'sleepH',c:'var(--band2)',label:'Sommeil',u:' h',bar:1}],{zero:1});
 chart('rhrChart',W,[{k:'rhr',c:'var(--band2)',label:'FC repos',u:' bpm'}],{band:S.r});
 chart('loadChart',W,[{k:'ctl',c:'var(--band2)',label:'Forme'},{k:'atl',c:'var(--acc)',label:'Fatigue'}],{zero:1});
 const B=D.best||{},t=240,pk=d=>B[d]/(d/1000);
 const rows=[['Objectif sub 40',t,'var(--acc)']].concat([['400','Meilleur 400 m'],['1000','Meilleur 1 km'],['5000','Meilleur 5 km']].filter(r=>B[r[0]]).map(r=>[r[1],pk(r[0]),'var(--band2)']));
 $('gap').innerHTML='<h3>Allure au km</h3>'+rows.map(r=>'<div class="r"><span>'+esc(r[0])+'</span><div class="t"><i style="width:'+Math.min(100,t/r[1]*100)+'%;background:'+r[2]+'"></i></div><b>'+Math.floor(r[1]/60)+':'+pad(Math.round(r[1]%60))+'</b></div>').join('')+(B['1000']?'<p class="src">Meilleurs efforts sur 90 jours, fractionnés compris. Ton meilleur 1 km projette environ '+Math.round(B['1000']*Math.pow(10,1.06)/60)+' min sur 10 km.</p>':'');
}

// ---------- coach hand-off ----------
function ctx(){
 const W=D?D.wellness:[],A=allActs().filter(a=>a.d.slice(0,10)>=addDays(todayISO,-28)).sort((p,q)=>p.d<q.d?-1:1),P=allEvs().filter(e=>e.d.slice(0,10)>=todayISO&&e.d.slice(0,10)<=addDays(todayISO,7));
 return 'Tu es mon coach d\'endurance et de musculation. Réponds en français, tutoiement, concret et bref.\n'+
 'Objectifs : 10 km en moins de 40 min vers le '+GOALS.d10+' (date estimée), puis le 90 km du Mont-Blanc fin juin 2027 (~6000 m D+). Je veux aussi être musclé et esthétique (Push/Pull/Legs à la maison).\n'+
 'Matériel UNIQUEMENT : 2 haltères de 12 kg, un kettlebell, des élastiques, une barre de traction. Charges légères : séries proches de l\'échec, tempo lent, unilatéral.\n'+
 'Règles : jamais deux séances intenses de suite ; HRV sous la normale, FC repos au-dessus ou sommeil < 6 h → facile ou repos ; Legs jamais la veille d\'un fractionné ; 80 % du volume en facile. Sois honnête si l\'objectif est trop ambitieux. Douleur qui dure → kiné.\n'+
 'Montre : Garmin Forerunner 255. FC seuil 183, FC max 202.\n'+
 'IMPORTANT : l\'allure moyenne d\'une séance de fractionné inclut échauffement et récupérations, elle ne dit rien de mon niveau. Juge mon niveau sur les répétitions (reps : distance@allure) et les meilleurs efforts.\n'+
 'Aujourd\'hui : '+todayISO+'. Normale HRV '+Math.round(S.h?S.h.m:0)+' ± '+Math.round(S.h?S.h.sd:0)+' ms, FC repos moyenne '+Math.round(S.r?S.r.m:0)+'.\n'+
 'Récupération 14 j (JSON) : '+JSON.stringify(W.slice(-14))+'\n'+
 'Séances 4 semaines (JSON ; gym = muscu, iv = blocs détectés) : '+JSON.stringify(A.map(a=>({d:a.d.slice(0,10),k:label(a),km:a.km||undefined,min:a.min,hr:a.hr||undefined,dplus:a.dplus||undefined,iv:a.iv||undefined,reps:a.reps||undefined,note:a.note||undefined})))+'\n'+
 'Prévu 7 j (JSON) : '+JSON.stringify(P.map(e=>({d:e.d.slice(0,10),n:e.name,desc:e.desc})))+'\n'+
 'Meilleurs efforts course 90 j (secondes) : '+JSON.stringify(D?D.best:{})+'\n';
}
async function handoff(text){
 try{await navigator.clipboard.writeText(text);$('askMsg').textContent='Copié. Dans Claude : colle, puis envoie.'}
 catch(e){$('askMsg').textContent='Copie impossible ici.';return}
 location.href='https://claude.ai/new';
}
$('askPlan').onclick=()=>handoff(ctx()+'\nPropose LA séance du jour (en tenant compte de ce qui est prévu). Donne la durée, les étapes avec allures min/km ou FC, ou séries × reps et tempo, et 2 phrases de pourquoi qui citent mes chiffres.');
$('ask').addEventListener('submit',e=>{e.preventDefault();const q=$('q').value.trim();if(q)handoff(ctx()+'\nMa question : '+q)});

// ---------- strength log → intervals.icu manual activity ----------
let gymType='Push';$('gymDate').value=todayISO;$('gymDate').max=todayISO;
document.querySelectorAll('#gymType button').forEach(x=>x.onclick=()=>{gymType=x.dataset.p;document.querySelectorAll('#gymType button').forEach(y=>y.setAttribute('aria-pressed',y===x))});
$('gym').addEventListener('submit',async e=>{e.preventDefault();if(!cfg){$('gymMsg').textContent='Connecte intervals.icu dans Réglages.';return}
 const d=$('gymDate').value||todayISO,min=Math.max(5,Math.min(240,+$('gymMin').value||45)),btn=e.submitter||$('gym').querySelector('[type=submit]');
 btn.disabled=true;$('gymMsg').textContent='Enregistrement…';
 try{const a=await api('/activities/manual',cfg,{method:'POST',body:JSON.stringify({type:'WeightTraining',name:gymType,start_date_local:d+'T18:00:00',moving_time:min*60,description:$('gymNote').value.trim()||undefined,external_id:'ppl-'+d+'-'+gymType})});
  if(a&&a.id)extraActs[a.id]=mapAct({...a,type:'WeightTraining',name:gymType,start_date_local:d+'T18:00:00',moving_time:min*60,description:$('gymNote').value.trim()});
  $('gymMsg').textContent=gymType+' du '+fr(d)+' enregistré.';$('gymNote').value='';renderToday();renderGoals()}
 catch(err){$('gymMsg').textContent=err.message}
 finally{btn.disabled=false}
});

// ---------- settings ----------
$('cfg').addEventListener('submit',async e=>{e.preventDefault();const c={id:$('aid').value.replace(/\s/g,'').toLowerCase(),key:$('akey').value.replace(/\s/g,'')};$('setupMsg').textContent='Connexion…';
 try{D=await load(c);cfg=c;put(KS,c);put(KC,D);$('akey').value='';$('setupMsg').textContent='Connecté ('+c.id+'). Ta clé reste sur ce téléphone.';render();show('today')}catch(err){$('setupMsg').textContent=err.message}});
$('wipe').onclick=()=>{[KS,KC,'icu-cache','icu-cfg','ppl-log'].forEach(k=>{try{localStorage.removeItem(k)}catch(e){}});location.reload()};

// ---------- boot: cached data first, then live ----------
(async()=>{
 D=get(KC);if(D)render();
 if(!cfg){$('headline').textContent='Connecte intervals.icu';show('set');return}
 $('aid').value=cfg.id;$('setupMsg').textContent='Connecté ('+cfg.id+'). Ta clé reste sur ce téléphone.';
 try{D=await load(cfg);put(KC,D);render()}
 catch(err){$('pulled').textContent=(D?'Hors ligne · données de '+new Date(D.pulled).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+'. ':'')+err.message}
})();
document.addEventListener('visibilitychange',async()=>{if(document.visibilityState==='visible'&&cfg&&D&&Date.now()-new Date(D.pulled)>15*60e3){try{D=await load(cfg);put(KC,D);render()}catch(e){}}});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
}
