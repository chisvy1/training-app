{
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const localISO=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const addDays=(iso,n)=>{const d=new Date(iso+'T12:00');d.setDate(d.getDate()+n);return localISO(d)};
const today=new Date(),todayISO=localISO(today);
const fr=(s,o={weekday:'short',day:'numeric',month:'short'})=>new Date(s.slice(0,10)+'T12:00').toLocaleDateString('fr-FR',o);
const pace=(min,km)=>{const s=Math.round(min*60/km);return Math.floor(s/60)+':'+pad(s%60)};
const fmt=s=>{s=Math.round(s);return Math.floor(s/60)+':'+pad(s%60)};
const r1=(x,n=1)=>x==null?null:Math.round(x*10**n)/10**n;
const get=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};
const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const KS='icu-cfg',KC='icu-cache2';
const ATHLETE={cm:'175-176',kg:70}; // as told by the user; a weight logged in intervals.icu takes over
const GOALS={race10:'fév.-mars · date à fixer',d10:'2027-02-05',dmb:'2027-06-25'}; // 10 km test (plan), 90 km du Mont-Blanc (official date)

// ---------- intervals.icu (key stays in this phone's storage) ----------
const api=(path,c,opt)=>req('/athlete/'+encodeURIComponent(c.id)+path,c,opt);
async function req(path,c,opt={}){
 const r=await fetch('https://intervals.icu/api/v1'+path,{...opt,headers:{Authorization:'Basic '+btoa('API_KEY:'+c.key),...(opt.body?{'Content-Type':'application/json'}:{})}});
 if(!r.ok){const e=new Error(r.status===401?'Clé refusée par intervals.icu : vérifie qu\'elle est collée en entier, sans espace.':(r.status===403||r.status===404)&&path.startsWith('/athlete/')?'ID athlète inconnu (format i123456).':'intervals.icu a répondu '+r.status);e.status=r.status;throw e}
 return r.status===204?null:r.json();
}
const mapAct=x=>({mhr:x.max_heartrate,cal:x.calories,dneg:x.total_elevation_loss,dec:x.decoupling,ef:x.icu_efficiency_factor,stride:x.average_stride,zones:x.icu_hr_zones,elapsed:x.elapsed_time,lthr:x.lthr,hrmax:x.athlete_max_hr,reps:x.reps,tz:x.icu_hr_zone_times,int:x.icu_intensity,trimp:x.trimp,cad:x.average_cadence,id:x.id,d:x.start_date_local,type:x.type,name:x.name,km:r1((x.distance||0)/1000,2),min:r1((x.moving_time||0)/60),load:x.icu_training_load,hr:r1(x.average_heartrate,0),dplus:r1(x.total_elevation_gain,0),laps:x.icu_lap_count,iv:x.interval_summary,note:x.description});
const mapEv=x=>({ext:x.external_id,id:x.id,d:x.start_date_local,cat:x.category,type:x.type,name:x.name,desc:x.description,min:x.moving_time?Math.round(x.moving_time/60):null});
const mapW=x=>{const o={d:x.id,hrv:x.hrv,rhr:x.restingHR,sleepH:x.sleepSecs?r1(x.sleepSecs/3600):null,ctl:r1(x.ctl),atl:r1(x.atl)};WK.forEach(k=>{if(x[k]!=null)o[k]=x[k]});return o};
// every wellness field Garmin/intervals.icu may fill; all go to the coach
const WK=['vo2max','sleepScore','sleepQuality','avgSleepingHR','spO2','respiration','steps','stress','readiness','rampRate','weight','soreness','fatigue','mood','motivation','injury','hrvSDNN','baevskySI'];
async function load(c){
 const from=addDays(todayISO,-41),q='?oldest='+from+'&newest='+todayISO;
 const [w,a,e,pc,ath]=await Promise.all([api('/wellness'+q,c),api('/activities'+q,c),api('/events?oldest='+from+'&newest='+addDays(todayISO,120),c),api('/pace-curves.json?type=Run&curves=90d',c).catch(()=>null),api('',c).catch(()=>null)]);
 // interval sessions: their average pace hides the reps, so fetch each rep's pace
 const recent=a.filter(x=>x.type==='Run'&&x.icu_lap_count>=5);
 await Promise.all(recent.map(async x=>{try{const iv=await req('/activity/'+encodeURIComponent(x.id)+'/intervals',c);
  x.reps=(iv.icu_intervals||[]).filter(i=>i.type==='WORK'&&i.distance>=100&&i.moving_time>=20&&i.moving_time<=900).slice(0,20).map(i=>({m:Math.round(i.distance),t:i.moving_time,hr:i.average_heartrate?Math.round(i.average_heartrate):undefined}))}catch(e){}}));
 // long trail outings over 2 years, for the Mont-Blanc estimate; refetched once a day
 let tr=get('trails');if(!tr||tr.at!==todayISO){try{const L=await api('/activities?oldest='+addDays(todayISO,-730)+'&newest='+todayISO,c);
  tr={at:todayISO,L:L.filter(x=>x.moving_time>=5400&&x.distance>0&&(x.type==='TrailRun'||x.type==='Run'&&x.total_elevation_gain/(x.distance/1000)>=30)).map(x=>({d:x.start_date_local.slice(0,10),km:r1(x.distance/1000),dp:Math.round(x.total_elevation_gain||0),t:x.elapsed_time||x.moving_time}))};put('trails',tr)}catch(e){}}
 const best={};if(pc&&pc.list&&pc.list[0]){const l=pc.list[0];l.distance.forEach((d,i)=>{const k=Math.round(d);if([400,1000,2000,3000,5000,10000].includes(k))best[k]=l.values[i]})}
 return{pulled:new Date().toISOString(),best,from,name:ath&&ath.firstname||'', // only a real first name, never the username

  wellness:w.map(mapW),
  activities:a.map(mapAct).sort((p,q)=>p.d<q.d?-1:1),events:e.map(mapEv)};
}

// ---------- classification ----------
const RUNT=t=>t==='Run'||t==='TrailRun',GYM=['WeightTraining','Workout'];
const kind=a=>a.type==='TrailRun'?'trail':a.type==='Run'?(a.laps>=5?'iv':'run'):GYM.includes(a.type)?'gym':'other'; // many laps = interval session
const label=a=>({iv:'Fractionné',run:'Course',trail:'Trail',gym:a.name||'Renfo',other:{AlpineSki:'Ski'}[a.type]||a.type})[kind(a)];
const actLine=a=>kind(a)==='other'||kind(a)==='gym'?label(a)+' · '+Math.round(a.min)+' min':label(a)+' · '+a.km+' km · '+pace(a.min,a.km)+'/km · '+Math.round(a.min)+' min';

let D=null,cfg=get(KS),cal=new Date(today.getFullYear(),today.getMonth(),1),selDay=todayISO;
const extraActs={},extraEvs={};

// ---------- tabs ----------
function show(v){document.querySelectorAll('.view').forEach(s=>s.classList.toggle('on',s.id==='v-'+v));document.querySelectorAll('nav.tabs button').forEach(x=>x.dataset.v===v?x.setAttribute('aria-current','page'):x.removeAttribute('aria-current'));scrollTo(0,0);if(v==='cal')renderCal();if(v==='renfo')renderReels();if(v==='form'&&D)drawCharts()}
document.querySelectorAll('nav.tabs button').forEach(x=>x.onclick=()=>show(x.dataset.v));

// ---------- header + today ----------
let st=['ok','',''],S={};
function stats(W,k){const v=W.map(x=>x[k]).filter(x=>x!=null);if(!v.length)return{m:0,sd:1};const m=v.reduce((a,b)=>a+b,0)/v.length;return{m,sd:Math.sqrt(v.reduce((a,b)=>a+(b-m)**2,0)/v.length)||1}}
// "feu" sheet: each signal placed against its normal band (mean ± 1 sd), the band drawn on mean ± 3 sd
// sheets open without a focus ring on their first button (touch UI)
{const sm=HTMLDialogElement.prototype.showModal;HTMLDialogElement.prototype.showModal=function(){sm.call(this);if(document.activeElement)document.activeElement.blur()}}
function openFeu(st){$('feu2').lastChild.textContent=st[1];
 const row=(l,v,u,b,good,hint,dec)=>{if(v==null)return'';const q=x=>String(dec?Math.round(x*10)/10:Math.round(x)).replace('.',',');const lo=b.m-3*b.sd,X=x=>Math.max(0,Math.min(100,(x-lo)/(6*b.sd)*100)),d=v-b.m,ok=good>0?d>=-b.sd*.5:d<=b.sd*.5;
  return'<div class="fm"><div class="row"><b>'+l+' '+String(v).replace('.',',')+u+'</b><span style="color:var('+(ok?'--okd':'--warnd')+')">'+(d>=0?'+':'−')+q(Math.abs(d))+(ok?' ✓':' !')+'</span></div><div class="fbar"><u style="left:'+X(b.m-b.sd)+'%;width:'+(X(b.m+b.sd)-X(b.m-b.sd))+'%"></u><i style="left:'+X(v)+'%"></i></div><small>Ta normale : '+q(b.m-b.sd)+'-'+q(b.m+b.sd)+u+'. '+hint+'</small></div>'};
 $('feuM').innerHTML=row('HRV',S.lh&&S.lh.hrv,' ms',S.h,1,'Plus haut = mieux récupéré.')+row('FC repos',S.lr&&S.lr.rhr,'',S.r,-1,'Plus bas = mieux.')+row('Sommeil',S.ls&&S.ls.sleepH,' h',S.s,1,'',1);
 $('feuNo').onclick=()=>$('feuSheet').close();$('feuSheet').showModal()}
function render(){
 const W=D.wellness;const last=k=>{for(let i=W.length-1;i>=0;i--)if(W[i][k]!=null)return W[i];return null};
 S={h:stats(W,'hrv'),r:stats(W,'rhr'),s:stats(W,'sleepH'),lh:last('hrv'),lr:last('rhr'),ls:last('sleepH'),ll:last('ctl')};
 $('date').textContent=today.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});
 // the watch only reaches intervals.icu after it syncs with Garmin Connect (Bluetooth): no night today = pending, not yesterday's score
 const tw=W.find(x=>x.d===todayISO),wait=!tw||(tw.hrv==null&&tw.sleepH==null);S.wait=wait;
 if(wait){dialRec=null;$('readyT').textContent='en attente';$('feu').dataset.l='';[...$('seg5').children].forEach(x=>x.className='');
  $('readyD').textContent='Ta montre n\'a pas encore envoyé ta nuit. Ouvre Garmin Connect avec le Bluetooth activé, puis tire l\'écran vers le bas.';$('feu').onclick=null}
 else if(S.lh&&S.lr){
  // readiness 0-100: HRV and resting HR vs own normal, plus sleep; our formula, not Garmin's
  const cl=x=>Math.max(-2,Math.min(2,x)),zh=cl((S.lh.hrv-S.h.m)/S.h.sd),zr=cl((S.lr.rhr-S.r.m)/S.r.sd),zs=S.ls?cl((S.ls.sleepH-S.s.m)/S.s.sd):0;
  const sc=Math.max(0,Math.min(100,Math.round(60+12*zh-8*zr+5*Math.min(zs,1))));S.score=sc;
  dialRec=sc;
  st=sc>=70?['ok','Bonne','Fais la séance comme prévue']:sc>=50?['warn','Moyenne','Séance OK, sans forcer']:['bad','Faible','Footing très facile ou repos'];
  st[2]+='. HRV '+(zh>=0?'au-dessus':'sous')+' de ta normale, '+(S.ls?String(S.ls.sleepH).replace('.',',')+' h de sommeil':'sommeil inconnu')+', FC repos '+(zr<=0?'basse':'haute')+'.';
  $('readyT').textContent=st[1].toLowerCase();$('feu').dataset.l=st[0];$('seg5').innerHTML='<i></i>'.repeat(5).replace(/<i>/g,(m,o)=>m);[...$('seg5').children].forEach((x,k)=>x.className=k<Math.max(1,Math.min(5,Math.round(sc/20)))?'on':'');$('readyD').textContent=st[2];$('feu').onclick=()=>openFeu(st);
  document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{show('form');const c=$(b.dataset.go);if(c){const g=Object.keys(FSUB).find(k=>FSUB[k].includes(c.id));if(g)formSub(g);setTimeout(()=>c.scrollIntoView({block:'start'}),50)}});
 }
 $('pulled').textContent='Vérifié à '+new Date(D.pulled).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})+(S.wait?' · montre pas encore synchronisée aujourd\'hui':' · montre synchronisée');
 renderToday();renderDial();renderWrap();renderGoals();renderRenfo();renderShoes();renderZones();if($('v-cal').classList.contains('on'))renderCal();if($('v-form').classList.contains('on'))drawCharts();
}
// short label of a planned session for the week strip: VMA, 4×4, Test, 3×2k, 12k, 40'
const shortEv=e=>{const n=e.name||'',k=n.match(/(\d+) × (\d+) km/),l=n.match(/(\d+) km/);const r=n.match(/\d+ × (\d+) m\b/);return /^Footing/.test(n)&&e.min?e.min+"'":/Pyramide/.test(n)?'Pyra':/30\/30/.test(n)?'30/30':/^\d+ × \d+ min/.test(n)?n.replace(/^(\d+) × (\d+) min.*/,"$1×$2'"):r?r[1]:/VMA/.test(n)?'VMA':/4×4/.test(n)?'4×4':/TEST/i.test(n)?'Test':k?k[1]+'×'+k[2]+'k':/longue/i.test(n)&&l?l[1]+'k':e.min?e.min+"'":'•'};
// score counts up once per page load (render runs again when fresh data arrives)
let counted=false;function countUp(el,v){if(counted||matchMedia('(prefers-reduced-motion: reduce)').matches){el.textContent=v;return}counted=true;const t0=performance.now();
 const f=t=>{const p=Math.min(1,(t-t0)/900);el.textContent=Math.round(v*(1-Math.pow(1-p,3)));if(p<1)requestAnimationFrame(f)};requestAnimationFrame(f)}
// guided view of a plain-text planned session: a strip shaped like the workout (width = time, height = intensity) + the steps
const secOf=p=>{const [a,b]=p.split(':');return +a*60+ +b},inten=p=>Math.max(.08,Math.min(1,(360-p)/(360-200)));
function steps(desc){const S=[],notes=[];let km=0;
 desc.split('\n').map(l=>l.trim()).filter(Boolean).forEach(l=>{if(/^\(allures/.test(l))return;
  const rec=l.match(/récup (\d+)(?::(\d\d))? (min|s)/),rs=rec?(rec[3]==='s'?+rec[1]:+rec[1]*60+(+rec[2]||0)):/retour en marchant/.test(l)?45:0;
  let m=l.match(/^(?:(\d+) × )?(\d+(?:,\d+)?) (m|km|min|s)\b.*?(\d:\d\d)(?:-\d:\d\d)?\/km/),c=l.match(/^(\d+) côtes de (\d+) s/),w=l.match(/^(\d+) min/);
  if(m){const n=+(m[1]||1),a=+m[2].replace(',','.'),p=secOf(m[4]),t=m[3]==='m'?a/1000*p:m[3]==='km'?a*p:m[3]==='min'?a*60:a,i=inten(p);
   km+=n*t/p+(rs?(n===1?1:n-1)*rs/400:0);S.push({l,pace:m[4],seg:Array.from({length:n},(_,k)=>[[t,i]].concat(rs&&(k<n-1||n===1)?[[rs,.1]]:[])).flat(),i});
   const st=l.match(/^\d+ min/);if(st&&m[3]!=='min'){S[S.length-1].seg.unshift([+st[0].split(' ')[0]*60,.15]);km+=st[0].split(' ')[0]*60/340}}
  else if(c){const n=+c[1];km+=n*.1;S.push({l,seg:Array.from({length:n},()=>[[+c[2],.9],[60,.1]]).flat(),i:.9})}
  else if(w){km+=w[1]*60/340;S.push({l,seg:[[+w[1]*60,.15]],i:.15,wu:1})}else notes.push(l)});
 return{S,notes,km}}
function guide(desc,name){const {S,notes}=steps(desc),wrap=document.createElement('div');wrap.className='guide';if(!S.length){wrap.textContent=desc;return wrap}
 const tot=S.reduce((a,s)=>a+s.seg.reduce((b,x)=>b+x[0],0),0),fr=document.createElement('div');fr.className='frise';fr.setAttribute('aria-hidden','true');
 S.forEach(s=>s.seg.forEach(([t,i])=>{const b=document.createElement('i');b.style.flexGrow=t;b.style.height=(8+i*34)+'px';b.className=i>.6?'w':i>.3?'m':'e';fr.append(b)}));
 const tl=document.createElement('div');tl.className='gtot';tl.textContent='≈ '+Math.round(tot/60)+' min';
 const ol=document.createElement('ol');S.forEach((s,k)=>{const li=document.createElement('li');li.className=s.i>.6?'w':s.i>.3?'m':'e';
  const lab=s.wu&&S.length>1?(k===0?'Échauffement':k===S.length-1?'Retour au calme':''):'';
  if(lab){const b=document.createElement('b');b.textContent=lab;li.append(b)}
  const t=document.createElement('span');t.textContent=s.pace?s.l.replace(/ en trottinant/,'').replace(/ (?:à|vers|jusqu'à ~?) ?\d:\d\d(?:-\d:\d\d)?\/km/,'').replace(/ \(Z2, [^)]*\)/,''):s.l;li.append(t);
  if(s.pace){const p=document.createElement('em');p.textContent=s.pace+'/km';li.append(p)}ol.append(li)});
 const det=document.createElement('details');det.className='gdet2';const sm=document.createElement('summary');sm.textContent='Voir la séance';det.append(sm,fr,ol);notes.forEach(n=>{const p=document.createElement('p');p.className='gnote';p.textContent=n;det.append(p)});
 wrap.append(det);return wrap}
// why this session (the "brief"), by type
const whyEv=n=>{n=n||'';return /seuil/i.test(n)?'Le seuil à la norvégienne : beaucoup de temps d\'effort, au cardio, sans te cramer.':/30\/30/.test(n)?'Courir vite sans s\'épuiser : foulée et vitesse.':/× 3 min/.test(n)?'Du temps près de ta VO2 max : le meilleur levier pour ton 5 et ton 10 km.':/4×4/.test(n)?'Développe ton VO2 max : 4 blocs durs mais tenables, c\'est la séance reine des Norvégiens.':/TEST/i.test(n)?'Un chrono pour savoir où tu en es et recaler tes allures.':/sub 40|4:00/.test(n)&&isHard(n)?'L\'allure exacte du sub 40 : ton corps apprend à la tenir.':isHard(n)?'Ta vitesse max (VMA) : c\'est elle qui tire ton 10 km vers le bas.':/longue/i.test(n)?'L\'endurance de base, le socle du sub 40 et du Mont-Blanc. Lent, c\'est bien.':/côtes/.test(n)?'Force et foulée, sans fatigue.':/100 m|200 m|1 min/.test(n)?'Footing facile + quelques accélérations pour garder du rythme.':'Récupérer tout en gardant du volume. Facile, vraiment.'};
// after the run (the "debrief"): did it match the plan? intervals → rep pace vs target, easy runs → HR vs SV1
function debrief(a,pe,z){const tp=pe&&(tgtPace(pe.name).match(/\d:\d\d/)||[])[0],sec=x=>+x.split(':')[0]*60+ +x.split(':')[1];
 if(pe&&isHard(pe.name)&&tp&&a.reps&&a.reps.length){const T=sec(tp),W=a.reps.filter(r=>r.m>=150&&r.t/r.m*1000<T+25);if(W.length){const p=W.reduce((s,r)=>s+r.t/r.m*1000,0)/W.length,d=Math.round(p-T);
  return (Math.abs(d)<=3?'Pile dans l\'allure : ':d<0?'Plus vite que la cible ('+(-d)+' s/km) : solide, mais ne te crame pas. ':'Un peu en dessous de la cible (+'+d+' s/km). ')+W.length+' répétitions à '+fmt(p)+'/km en moyenne.'}}
 const cap=z?z.sv1:158;if(!pe||!isHard(pe.name)){if(!a.hr)return'';return a.hr>cap+3?'FC moyenne '+a.hr+', au-dessus de '+cap+' : trop vite pour une sortie facile. Ralentis la prochaine fois.':'Bien maîtrisé : FC moyenne '+a.hr+', sous '+cap+'.'}return''}
// weekly wrap, Sunday (this week) and Monday (last week)
function renderWrap(){const wd=new Date(todayISO+'T12:00').getDay(),box=$('wrap');if(wd!==0&&wd!==1){box.hidden=true;return}
 const m=wd===1?addDays(monday(todayISO),-7):monday(todayISO),end=addDays(m,6),A=allActs().filter(a=>a.d.slice(0,10)>=m&&a.d.slice(0,10)<=end),R=A.filter(a=>RUNT(a.type)),
  P=allEvs().filter(e=>isPlan(e)&&e.d.slice(0,10)>=m&&e.d.slice(0,10)<=end),km=R.reduce((p,a)=>p+a.km,0),dp=A.reduce((p,a)=>p+(a.dplus||0),0),lg=R.reduce((p,a)=>Math.max(p,a.km),0),
  pk=allActs().filter(a=>RUNT(a.type)&&monday(a.d)===addDays(m,-7)).reduce((p,a)=>p+a.km,0),hard=R.filter(a=>kind(a)==='iv').length,miss=P.filter(e=>!R.some(a=>a.d.slice(0,10)===e.d.slice(0,10))).length;
 const f=x=>String(Math.round(x*10)/10).replace('.',',');
 box.innerHTML='<h3>'+(wd===1?'Ta semaine dernière':'Ta semaine')+'</h3><div class="wk"><b>'+f(km)+' km</b><span>'+(pk?(km>=pk?'+':'')+Math.round((km-pk)/pk*100)+' % vs la précédente':'')+'</span></div>'+
  '<dl><div><dt>Sorties</dt><dd>'+R.length+'</dd></div><div><dt>Plus longue</dt><dd>'+f(lg)+' km</dd></div><div><dt>D+</dt><dd>'+Math.round(dp)+' m</dd></div></dl>'+
  '<p>'+(miss&&wd===1?miss+' séance'+(miss>1?'s':'')+' du plan pas faite'+(miss>1?'s':'')+' : pas grave, on ne rattrape pas. ':'')+(hard?hard+' séance'+(hard>1?'s':'')+' de fractionné. ':'Pas de fractionné cette semaine. ')+(pk&&km>pk*1.15?'Gros volume en plus : surveille la fatigue.':'')+'</p>';
 box.hidden=false}
// theme: montre (default) / aurore / pastel
let dialRec=null,dialWk=[0,0];
function applyTheme(t){document.documentElement.dataset.theme=t;put('theme',t);document.querySelectorAll('#themeSeg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===t));
 document.querySelectorAll('meta[name=theme-color]').forEach(m=>m.content=t==='montre'?'#0b1220':t==='aurore'?'#c9d6ff':m.media.includes('dark')?'#14131a':'#f6f4fa')}
applyTheme('montre'); // single design now
// watch-face dial (Montre theme): outer ring = recovery, inner ring = week km done / planned
function renderDial(){const h=document.querySelector('#planBody h2');$('dT').textContent=h?h.firstChild.textContent.trim():'Repos';$('dS').textContent=dialRec!=null?'Récup '+Math.round(dialRec)+' %':S.wait?'Récup en attente':'';
 $('dRec').style.strokeDashoffset=867*(1-Math.max(0,Math.min(1,(dialRec||0)/100)));$('dWk').style.strokeDashoffset=741*(1-(dialWk[1]?Math.min(1,dialWk[0]/dialWk[1]):0));
 $('dRec').style.stroke='var(--'+(dialRec>=70?'okd':dialRec>=50?'warnd':'badd')+')'}
function renderToday(){
 const evs=allEvs().filter(e=>e.d.slice(0,10)===todayISO&&e.cat!=='NOTE'),done=allActs().filter(a=>a.d.slice(0,10)===todayISO);
 const body=$('planBody');body.innerHTML='';
 const sun=addDays(todayISO,(7-new Date(todayISO+'T12:00').getDay())%7),asked=get('hardAsk')||{},
  extra=cfg&&done.some(a=>kind(a)==='iv')&&!evs.some(e=>isPlan(e)&&isHard(e.name))&&!asked[todayISO]?allEvs().filter(e=>isPlan(e)&&isHard(e.name)&&e.d.slice(0,10)>todayISO&&e.d.slice(0,10)<=sun):[];
 if(extra.length){const box=document.createElement('div');box.className='skipbox';const p=document.createElement('p');
  p.textContent='Tu as fait du fractionné aujourd\'hui : c\'est ta séance dure de la semaine. On remplace '+extra.map(e=>'« '+e.name+' » ('+fr(e.d,{weekday:'long'})+')').join(' et ')+' par un footing facile ?';
  const yes=document.createElement('button');yes.className='main';yes.type='button';yes.textContent='Oui, footing facile';const no=document.createElement('button');no.type='button';no.textContent='Non, je garde';
  const m=document.createElement('p');m.className='msg';const row=document.createElement('div');row.className='skiprow';row.append(yes,no);box.append(p,row,m);body.append(box);
  no.onclick=()=>{asked[todayISO]=1;put('hardAsk',asked);box.remove()};
  yes.onclick=async()=>{yes.disabled=no.disabled=true;m.textContent='Mise à jour…';try{for(const e of extra)await req('/athlete/'+encodeURIComponent(cfg.id)+'/events/'+encodeURIComponent(e.id),cfg,{method:'PUT',body:JSON.stringify({name:'Footing 40 min · 5:30-5:50',description:'40 min en footing Z2 (5:30-5:50/km, FC sous 158)\nÀ la place de : '+e.name+', déjà fait en fractionné le '+fr(todayISO,{weekday:'long',day:'numeric'})+'.',moving_time:2400})});
   asked[todayISO]=1;put('hardAsk',asked);D=await load(cfg);put(KC,D);render()}catch(x){m.textContent=x.message;yes.disabled=no.disabled=false}}}
 const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
 const mis=cfg&&!extra.length?missedHard():null;
 if(mis){const{e,t}=mis,box=el('div','skipbox'),p=el('p','','Tu as sauté « '+e.name.split(' · ')[0]+' » '+fr(e.d,{weekday:'long'})+'. '+(t?'Je la mets '+fr(t.d,{weekday:'long'})+' à la place de « '+t.name.split(' · ')[0]+' » ?':'Plus de place cette semaine sans enchaîner deux séances dures : on la laisse tomber.'));
  const row=el('div','skiprow'),m=el('p','msg'),no=el('button','',t?'Laisser tomber':'OK');no.type='button';if(t){const y=el('button','main','Oui, '+fr(t.d,{weekday:'long'}));y.type='button';row.append(y);
   y.onclick=async()=>{y.disabled=no.disabled=true;m.textContent='Mise à jour…';const a='/athlete/'+encodeURIComponent(cfg.id)+'/events/';
    try{await req(a+encodeURIComponent(t.id),cfg,{method:'PUT',body:JSON.stringify({name:e.name,description:e.desc||'',moving_time:(e.min||0)*60})});await req(a+encodeURIComponent(e.id),cfg,{method:'DELETE'}).catch(x=>{if(x.status!==404)throw x});D=await load(cfg);put(KC,D);render()}catch(x){m.textContent=x.message;y.disabled=no.disabled=false}}}
  row.append(no);box.append(p,row,m);body.append(box);no.onclick=()=>{const k=get('misAsk')||{};k[e.id]=1;put('misAsk',k);box.remove()}}
 let chgE=null;const dn=done.filter(a=>RUNT(a.type)&&a.km>0).sort((p,q)=>q.km-p.km)[0];
 body.closest('.hero').dataset.s=dn?'done':evs.some(e=>isHard(e.name))?'hard':evs.length?'easy':'rest';
 // already ran today: show what was done (the plan's name when it matches), not the plan again
 if(dn){const pe=evs.find(isPlan),h=el('h2','st',pe?pe.name.split(' · ')[0]:label(dn));const ok=el('span','okb','✓ Fait');h.append(' ',ok);body.append(h);
  const tg=el('div','tg'),st=(v,u)=>{const x=el('span');x.append(el('b','',v),u);tg.append(x)};st(String(dn.km).replace('.',','),' km');st(pace(dn.min,dn.km),' /km');if(dn.hr)st(String(dn.hr),' bpm moy.');body.append(tg);
  const db=debrief(dn,pe,zones());if(db)body.append(el('p','brief',db));
  const lk=el('button','gdet2 lk','Voir le détail ›');lk.type='button';lk.onclick=()=>openAct(dn);body.append(lk)}
 else if(evs.length)evs.forEach(e=>{const nm=e.name||e.type,pc=tgtPace(nm);body.append(el('h2','st',nm.split(' · ')[0]));if(isPlan(e))body.append(el('p','brief',whyEv(nm)));
  if(isPlan(e)&&!done.length&&cfg)chgE=e;
  const ch=el('div','tg'),m=(e.desc||'').match(/(\d+ × \d+ (?:m|km|min)) à (\d:\d\d\/km)/),r=(e.desc||'').match(/récup ([^\n,]+?)(?: en trottinant| en marchant)?(?:\n|$)/),hb=(e.desc||'').match(/(\d{3}-\d{3}) bpm/),z=zones();
  const hr=hb?hb[1]+' bpm':z?(/VMA|Activation/.test(e.name)?'FC '+(z.sv2+5)+'+':/Seuil/.test(e.name)?'FC '+(z.sv2-5)+'-'+(z.sv2+2):/Footing|Sortie|SL/.test(e.name)?'FC < '+z.sv1:''):'';if(pc){const x=el('span');x.append(el('b','',pc),' /km');ch.append(x)}if(hr){const x=el('span'),hv=hr.replace(/^FC /,'').replace(/ bpm$/,'');x.append(el('b','',hv),' FC');ch.append(x)}const sk=steps(e.desc||'').km;if(sk>1){const x=el('span');x.append(el('b','',String(Math.round(sk))),' km env.');ch.append(x)}else if(e.min){const x=el('span');x.append(el('b','',String(e.min)),' min');ch.append(x)}
  if(ch.childNodes.length)body.append(ch);
  body.append(guide(e.desc||'',e.name))});
 else{const nx=allEvs().filter(e=>e.cat!=='NOTE'&&e.d.slice(0,10)>todayISO).sort((a,b)=>a.d<b.d?-1:1)[0];
  body.append(el('h2','st',done.length?'Séance faite':'Repos'),el('div','muted',nx?(nx.d.slice(0,10)===addDays(todayISO,1)?'Demain':fr(nx.d,{weekday:'long',day:'numeric',month:'short'}))+' : '+nx.name:'Rien de prévu au plan.'))}
 $('chgBtn').hidden=!chgE;$('chgBtn').onclick=()=>openChg(chgE);
 if(done.length){done.filter(a=>a!==dn).forEach(a=>{const b=el('button','done tapd','✓ Fait : '+actLine(a)+' ›');b.type='button';b.onclick=()=>openAct(a);body.append(b)});evs.forEach(e=>{const c=vsPlan(e,done);if(c)body.append(el('p','vs',c))})}
 const pp=planProgress(),pg=$('prog');pg.hidden=true;$('wk').hidden=!pp||todayISO<pp.start||todayISO>pp.last;if(pp)$('wk').textContent='Semaine '+pp.wk+'/'+pp.tot;
 if(pp&&!pg.hidden){const pre=todayISO<pp.start,dt=Math.ceil((new Date(GOALS.d10+'T12:00')-new Date(todayISO+'T12:00'))/864e5);
  pg.querySelector('span').textContent=pre?'Plan : démarre '+fr(pp.start,{weekday:'long',day:'numeric',month:'short'}):'Test 10 km dans '+dt+' j';
  pg.querySelector('i').style.width=(pre?0:Math.min(100,(pp.wk-1)/pp.tot*100+100/pp.tot/2))+'%'}
 // week strip
 const m=monday(todayISO),acts=allActs(),pl=allEvs().filter(e=>e.cat!=='NOTE'),bars=[];
 ['L','M','M','J','V','S','D'].forEach((l,i)=>{const iso=addDays(m,i),da=acts.filter(a=>a.d.slice(0,10)===iso),ev=iso>=todayISO?pl.find(e=>e.d.slice(0,10)===iso):null,hasPlan=!!ev;
  const k=da.some(a=>kind(a)==='iv')?'iv':da.some(a=>kind(a)==='trail')?'trail':da.some(a=>kind(a)==='run')?'run':hasPlan?'plan':'';
  const hard=ev&&isHard(ev.name),dk=da.filter(a=>RUNT(a.type)).reduce((p,a)=>p+a.km,0),pk=ev&&!dk?steps(ev.desc||'').km:0,v=dk||pk,gym=da.some(a=>kind(a)==='gym');
  bars.push({l,k,hard,v,gym,today:iso===todayISO,txt:dk?String(Math.round(dk)):k==='plan'?shortEv(ev):''})});
 const mx=Math.max(8,...bars.map(b=>b.v));
 $('week').innerHTML=bars.map(b=>'<div class="wd'+(b.today?' today':'')+'"><span class="wv">'+esc(b.txt)+'</span><i class="wb '+b.k+(b.k==='plan'&&b.hard?' hard':'')+'" style="height:'+(b.v?Math.max(10,Math.round(b.v/mx*64)):4)+'px"></i>'+(b.gym?'<i class="wg"></i>':'')+'<span class="wdl">'+b.l+'</span></div>').join('');
 const wa=acts.filter(a=>RUNT(a.type)&&monday(a.d)===m),km=wa.reduce((s,a)=>s+a.km,0);dialWk=[km,km+bars.filter(b=>b.k==='plan').reduce((p,b)=>p+b.v,0)];
 // done + still to come (later days, or today if nothing run yet): a moved or skipped session can't make the count lie
 const ranToday=wa.some(x=>x.d.slice(0,10)===todayISO),left=pl.filter(e=>monday(e.d)===m&&(e.d.slice(0,10)>todayISO||e.d.slice(0,10)===todayISO&&!ranToday)).length;
 $('wkKm').textContent=wa.length+' faite'+(wa.length>1?'s':'')+(left?' · '+left+' à venir':'')+' · '+String(r1(km)).replace('.',',')+' km';
}
// Mont-Blanc 90 km: 92 km + 6330 m D+ = ~155 km-effort (100 m D+ = 1 km). Riegel exponent 1.08 on km-effort, from his long outings (>=40 km-effort).
// TRAILS0 = his long trails read on Garmin Connect (21 Dec 2026, total time); merged with what intervals.icu returns, same day = same outing
const KE_MB=92+6330/100,TRAILS0=[{d:'2026-10-23',n:'Carcassonne Trail',km:88.62,dp:3708,t:49584},{d:'2026-07-18',n:'Vaujany Trail',km:50.9,dp:3052,t:37238}];
const mbTrail=()=>{const by={};TRAILS0.concat((get('trails')||{}).L||[]).forEach(x=>{if(!by[x.d]||x.km>by[x.d].km)by[x.d]={n:by[x.d]&&by[x.d].n,...x}});
 const L=Object.values(by).map(x=>({...x,ke:x.km+x.dp/100})).filter(x=>x.ke>=40).sort((p,q)=>q.ke-p.ke);if(!L.length)return null;
 const P=L.map(x=>x.t*Math.pow(KE_MB/x.ke,1.08)).sort((p,q)=>p-q);return{lo:P[0],hi:P[P.length-1],L}};
const mbEst=t10=>[1.12,1.18].map(e=>t10*Math.pow(KE_MB/10,e));
const fmtD=d=>new Date(d+'T12:00').toLocaleDateString('fr-FR',{month:'short',year:'numeric'});
const hm=s=>{const m=Math.round(s/60);return Math.floor(m/60)+' h '+String(m%60).padStart(2,'0')};
// estimates that move with training: 10 km from the VMA of recent reps, Mont-Blanc from long trail outings; trend vs ~2 weeks ago
function renderGoals(){
 const days=d=>Math.ceil((new Date(d+'T12:00')-new Date(todayISO+'T12:00'))/864e5),z=zones(),mt=mbTrail(),mb=mt?[mt.lo,mt.hi]:z?mbEst(z.ten):null;
 const ago=(H,now)=>{const old=H.filter(x=>x.d<=addDays(todayISO,-14)).pop();return old?now-old.v:null};
 const H=get('mbHist')||{};if(mb){H[todayISO]=Math.round(mb[0]);put('mbHist',H)}
 const T=get('tenHist')||{};if(z){T[todayISO]=Math.round(z.ten);put('tenHist',T)}
 // same estimator on both ends: history only starts now, so the trend shows once 2 weeks are logged
 const d10=z?ago(Object.keys(T).sort().map(d=>({d,v:T[d]})),z.ten):null,dmb=mb?ago(Object.keys(H).sort().map(d=>({d,v:H[d]})),mb[0]):null;
 const tr=(d,f,small)=>d==null?['','nouvelle estimation']:Math.abs(d)<small?['','= stable']:d<0?['up','▼ '+f(-d)+' en 2 sem.']:['dn','▲ '+f(d)+' en 2 sem.'];
 const t10=tr(d10,x=>Math.round(x)+' s',3),tmb=tr(dmb,x=>x>=3600?hm(x):Math.round(x/60)+' min',300);
 const row=(go,n,v,t,sub)=>'<div class="est"><div><div class="n">'+n+'</div><div class="v">'+v+'</div></div><div class="d '+t[0]+'">'+t[1]+'</div><div class="s">'+sub+'</div></div>';
 $('goals').innerHTML=(z?row('f-ten','10 km',fmt(z.ten),t10,z.ten>2400?'Objectif 40:00, encore '+fmt(z.ten-2400):'Sous l\'objectif de 40:00'):'<p class="why">10 km : pas encore assez de fractionné pour estimer.</p>')+
  (mb?row('f-km','90 km Mont-Blanc',hm(mb[0]),tmb,'à '+hm(mb[1])+'. Objectif 15 h, J-'+days(GOALS.dmb)):'');
 
}
const monday=iso=>{const x=new Date(iso.slice(0,10)+'T12:00');x.setDate(x.getDate()-((x.getDay()+6)%7));return localISO(x)};
const vo2=()=>{const w=D?D.wellness:[];for(let i=w.length-1;i>=0;i--)if(w[i].vo2max)return w[i].vo2max;return null};

// ---------- zones: pace from recent interval reps, HR from intervals.icu thresholds ----------
function zones(){
 const A=allActs();let reps=A.flatMap(a=>(a.reps||[]).filter(r=>typeof r==='object'&&r.t>0&&r.m>0));
 // fallback when no interval reps are loaded: the best 400 m / 1 km / 2 km efforts from the pace curve
 if(reps.length<4&&D&&D.best)reps=reps.concat([400,1000,2000].filter(d=>D.best[d]).map(d=>({m:d,t:D.best[d]})));
 // each rep gives a VMA estimate: short reps are run above VMA, long ones below
 const est=reps.map(r=>r.m/r.t*3.6/(r.t<=75?1.06:r.t<=150?1.03:r.t<=330?0.97:0.92)).sort((a,b)=>b-a);
 if(est.length<2)return null;
 let vma=est[Math.floor(est.length*0.2)],src='reps'; // 80th percentile: best efforts without the single outlier
 // a 5 km test (run at ~94 % of VMA) is more reliable than reps: its time is the 90-day best 5 km of the pace curve
 const t5=allEvs().some(e=>/TEST 5 km/.test(e.name||'')&&e.d.slice(0,10)<=todayISO&&allActs().some(a=>a.type==='Run'&&a.d.slice(0,10)===e.d.slice(0,10)));
 if(t5&&D&&D.best&&D.best[5000]){vma=5000/D.best[5000]*3.6/0.94;src='test'}
 const L=A.filter(a=>a.lthr).sort((p,q)=>p.d<q.d?-1:1).pop()||{},sv2=L.lthr||183,max=L.hrmax||202,rest=S.lr?S.lr.rhr:50;
 const sv1=Math.round(rest+0.72*(max-rest)),p=x=>fmt(3600/(vma*x)),hr=(a,b)=>a?Math.min(a,max)+'–'+Math.min(b,max):'< '+b;
 return{vma,src,n:reps.length,sv1,sv2,max,ten:10000/(vma*0.9/3.6),rows:[
  ['Z1 · Récup',p(0.62)+' et +',hr(0,sv1-15)],
  ['Z2 · Footing',p(0.72)+'–'+p(0.62),hr(sv1-15,sv1)],
  ['SV1',p(0.75),hr(sv1-3,sv1+3)],
  ['Z3 · Tempo',p(0.84)+'–'+p(0.76),hr(sv1,sv2-6)],
  ['SV2 · Seuil',p(0.89)+'–'+p(0.85),hr(sv2-5,sv2+2)],
  ['Z4 · Allure 10 km',p(0.95)+'–'+p(0.89),hr(sv2,sv2+7)],
  ['Z5 · VMA',p(1.05)+'–'+p(0.95),hr(sv2+5,max)]]}
}
const zonesText=()=>{const z=zones();return z?'VMA estimée '+z.vma.toFixed(1)+' km/h ('+fmt(3600/z.vma)+'/km) sur '+z.n+' répétitions. SV1 ~'+z.sv1+' bpm, SV2 (seuil) '+z.sv2+' bpm. Zones (allure min/km ; FC) : '+z.rows.map(r=>r[0]+' '+r[1]+' ; '+r[2]).join(' | '):'Zones : pas assez de répétitions pour estimer la VMA.'};

// ---------- plan helpers ----------
// target pace shown for a session: the name's '· m:ss' part; footings with strides show the footing pace, not the strides'
const tgtPace=n=>/^Footing \+ \d+ × 100/.test(n||'')?'5:30-5:50':((n||'').split(' · ')[1]||'').replace(/^(vise|fin à) /,'');
const isPlan=e=>(e.ext||'').startsWith('plan-');
const isHard=n=>!/^Footing/.test(n||'')&&/VMA|4×4|TEST|Pyramide|× \d+ m\b|× \d+ km|× \d+ min|30\/30/i.test(n||'');
// where a skipped hard session goes: a later day this week (Mon-Sat, never Thu/Sun) holding an easy plan session (never the long run),
// with no hard session the day before or after; 2+ days later preferred so the body recovers. null = skip it this week
function moveTargets(e,evs){const d0=e.d.slice(0,10),sat=addDays(d0,6-((new Date(d0+'T12:00').getDay()+6)%7)),
 pl=evs.filter(x=>isPlan(x)&&x.id!==e.id),hardOn=d=>pl.some(x=>x.d.slice(0,10)===d&&isHard(x.name));
 const ok=pl.filter(x=>{const d=x.d.slice(0,10),wd=new Date(d+'T12:00').getDay();return d>d0&&d<=sat&&wd!==4&&wd!==0&&!isHard(x.name)&&!/longue/i.test(x.name)&&!hardOn(addDays(d,-1))&&!hardOn(addDays(d,1))}).sort((a,b)=>a.d<b.d?-1:1);
 return ok}
// hard plan session of this week, in the past, with no run that day and not already answered; target = a free easy day from today on
function missedHard(){const asked=get('misAsk')||{},A=allActs(),E=allEvs(),ranOn=d=>A.some(a=>RUNT(a.type)&&a.d.slice(0,10)===d),ranToday=ranOn(todayISO);
 const e=E.filter(x=>isPlan(x)&&isHard(x.name)&&x.d.slice(0,10)<todayISO&&monday(x.d)===monday(todayISO)&&!ranOn(x.d.slice(0,10))&&!asked[x.id]).pop();if(!e)return null;
 if(A.some(a=>kind(a)==='iv'&&a.d.slice(0,10)>e.d.slice(0,10)))return null; // intervals already run since: the week's hard work is done
 const ok=moveTargets(e,E).filter(x=>x.d.slice(0,10)>todayISO||x.d.slice(0,10)===todayISO&&!ranToday),t=ok.find(x=>x.d.slice(0,10)>todayISO)||ok[0]||null;return{e,t}}
const bestTarget=(e,ok)=>ok.find(x=>x.d.slice(0,10)>=addDays(e.d.slice(0,10),2))||ok[0]||null;
// "Changer" sheet: 1) what you do today, 2) where the hard session goes (or skip)
// tap outside a sheet (on the dimmed backdrop) closes it
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target!==d)return;const r=d.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)d.close()}));
function openChg(e){const hard=isHard(e.name),ok=hard?moveTargets(e,allEvs()):[];let mode='easy',t=hard?bestTarget(e,ok):null;
 $('chgSub').textContent=e.name;$('skipMsg').textContent='';$('chgQ2').hidden=!hard;$('chgQ2t').textContent='2 · '+(e.name.split(' · ')[0])+' passe';
 const note=()=>{$('chgNote').textContent=!hard?(mode==='easy'?'Ta séance devient un footing facile d\'1 h.':'La séance est retirée.'):t?(fr(t.d,{weekday:'long'}).replace(/^./,c=>c.toUpperCase())+' remplace « '+t.name+' ».'+(t.d.slice(0,10)>=addDays(e.d.slice(0,10),2)?' 2 jours de récup avant.':'')):'La séance saute cette semaine, le plan reprend normalement.'};
 const md=$('chgMode').querySelectorAll('button');md.forEach(b=>{b.setAttribute('aria-pressed',b.dataset.m===mode);b.onclick=()=>{mode=b.dataset.m;md.forEach(z=>z.setAttribute('aria-pressed',z===b));note()}});
 const dz=$('chgDays');dz.innerHTML='';[...ok,null].forEach(x=>{const b=document.createElement('button');b.type='button';b.textContent=x?fr(x.d,{weekday:'short',day:'numeric'})+(x===bestTarget(e,ok)&&ok.length>1?' · conseillé':''):'Sauter';
  b.setAttribute('aria-pressed',x===t);b.onclick=()=>{t=x;dz.querySelectorAll('button').forEach(z=>z.setAttribute('aria-pressed',z===b));note()};dz.append(b)});
 note();$('chgGo').disabled=false;$('chgGo').onclick=()=>{$('chgGo').disabled=true;skipToday(e,mode,t)};$('chgNo').onclick=()=>$('chgSheet').close();$('chgSheet').showModal()}
async function skipToday(e,mode,t){const a='/athlete/'+encodeURIComponent(cfg.id)+'/events/',msg=$('skipMsg');msg.textContent='Mise à jour…';
 try{if(t)await req(a+encodeURIComponent(t.id),cfg,{method:'PUT',body:JSON.stringify({name:e.name,description:e.desc||'',moving_time:(e.min||0)*60})});
  if(mode==='easy')await req(a+encodeURIComponent(e.id),cfg,{method:'PUT',body:JSON.stringify({name:'Footing facile 1 h · 5:30-5:50',description:'60 min en footing Z2 (5:30-5:50/km, FC sous 158)\nÀ la place de : '+e.name+'. Coupe à 40 min si ça tire.',moving_time:3600})});
  else await req(a+encodeURIComponent(e.id),cfg,{method:'DELETE'}).catch(x=>{if(x.status!==404)throw x});
  D=await load(cfg);put(KC,D);render();$('chgSheet').close()}catch(x){msg.textContent=x.message}finally{$('chgGo').disabled=false}}

function planProgress(){const p=allEvs().filter(isPlan).map(e=>e.d.slice(0,10)).sort();if(!p.length)return null;
 const w0=monday(p[0]),wk=d=>Math.round((new Date(monday(d)+'T12:00')-new Date(w0+'T12:00'))/6048e5)+1;return{wk:wk(todayISO),tot:wk(p[p.length-1]),start:p[0],last:p[p.length-1]}}
const abbr=n=>(n||'').replace(/^TEST.*/i,'Test').replace(/^Sortie longue.*/,'SL').replace(/^(VMA|Rappel).*/,'VMA').replace(/^Seuil.*/,'Seuil').replace(/^Tempo.*/,'Tempo').replace(/^4×4.*/,'4×4').replace(/^Footing \+.*/,'LD').replace(/^Footing.*/,'Foot').replace(/^Allure.*/,'Spé').replace(/^Activation.*/,'Activ.');
// planned "N × X m|km|min à M:SS/km" vs the reps actually run that day
function vsPlan(e,acts){const m=(e.desc||'').match(/(\d+) × (\d+) (m|km|min) à (\d):(\d\d)\/km/);if(!m)return'';
 const n=+m[1],v=+m[2],u=m[3],tgt=+m[4]*60+ +m[5],len=u==='km'?v*1000:v;
 const reps=acts.flatMap(a=>a.reps||[]).filter(r=>u==='min'?Math.abs(r.t-v*60)<=v*15:Math.abs(r.m-len)<=len*.25);
 if(!reps.length)return'';const avg=reps.reduce((s,r)=>s+r.t/r.m*1000,0)/reps.length,dl=Math.round(avg-tgt);
 return 'Cible '+m[4]+':'+m[5]+'/km · fait '+fmt(avg)+'/km en moyenne sur '+reps.length+'/'+n+' reps ('+(dl>0?'+':'')+dl+' s/km)'}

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
// week list (default) or month grid
let calM='w',wkStart=null;
document.querySelectorAll('#calMode button').forEach(b=>b.onclick=()=>{calM=b.dataset.m;document.querySelectorAll('#calMode button').forEach(z=>z.setAttribute('aria-pressed',z===b));$('calWeek').hidden=calM!=='w';$('calMonth').hidden=calM!=='m';renderCal()});
$('prevW').onclick=()=>{wkStart=addDays(wkStart,-7);renderCal()};$('nextW').onclick=()=>{wkStart=addDays(wkStart,7);renderCal()};
const COL={run:'var(--run)',iv:'var(--iv)',trail:'var(--trail)',gym:'var(--gym)',other:'var(--other)'};
function renderWeek(){wkStart=wkStart||monday(todayISO);const d0=new Date(wkStart+'T12:00');ensureMonth(d0.getFullYear(),d0.getMonth());const d6=new Date(addDays(wkStart,6)+'T12:00');ensureMonth(d6.getFullYear(),d6.getMonth());
 const A=allActs(),E=allEvs().filter(e=>e.cat!=='NOTE'),L=$('wkList');L.innerHTML='';const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
 const f=d=>new Date(d+'T12:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long'});$('weekT').textContent=f(wkStart).split(' ')[0]+' – '+f(addDays(wkStart,6));
 let km=0,dp=0,nd=0,nl=0;
 for(let i=0;i<7;i++){const iso=addDays(wkStart,i),da=A.filter(a=>a.d.slice(0,10)===iso),de=E.filter(e=>e.d.slice(0,10)===iso),ranR=da.some(a=>RUNT(a.type));
  const dt=el('div','dt');dt.append(el('small','',new Date(iso+'T12:00').toLocaleDateString('fr-FR',{weekday:'short'}).replace('.','')),el('b','',String(+iso.slice(8))));
  const mk=(tag,cls)=>{const r=el(tag,'wl'+(cls?' '+cls:'')+(iso===todayISO?' today':''));return r};
  da.forEach(a=>{if(RUNT(a.type)){km+=a.km;nd++}dp+=a.dplus||0;const pe=RUNT(a.type)&&de.find(e=>isPlan(e));const r=mk('button');r.type='button';r.onclick=()=>openAct(a);
   const nm=el('div','nm'),ic=el('i');ic.style.background=COL[kind(a)];nm.append(ic,(pe?pe.name.split(' · ')[0]:label(a)));const c=el('div');c.append(nm,el('div','sb',kind(a)==='gym'||kind(a)==='other'?Math.round(a.min)+' min'+(a.note?' · '+a.note:''):String(a.km).replace('.',',')+' km · '+pace(a.min,a.km)+'/km'+(a.hr?' · FC '+a.hr:'')));
   r.append(dt.cloneNode(true),c,el('span','stt ok','✓ Fait'));L.append(r)});
  de.filter(e=>!(ranR&&isPlan(e))).forEach(e=>{const past=iso<todayISO;if(!past)nl++;const r=mk('details');if(past)r.classList.add('missed');const sm=el('summary');const nm=el('div','nm'),ic=el('i');ic.style.background=isHard(e.name)?'var(--iv)':'var(--run)';nm.append(ic,(e.name||'').split(' · ')[0]);
   const c=el('div');c.append(nm,el('div','sb',(tgtPace(e.name)?tgtPace(e.name)+'/km':'')+(iso===todayISO?' · aujourd\'hui':'')));sm.append(dt.cloneNode(true),c,el('span','stt '+(past?'ko':'pv'),past?'Sauté':'Prévu'));r.append(sm,guide(e.desc||'',e.name));L.append(r)});
  if(!da.length&&!de.length){const r=mk('div','off');const c=el('div','nm','Repos');r.append(dt,c,el('span'));L.append(r)}}
 $('weekS').textContent=String(r1(km)).replace('.',',')+' km'+(dp?' · '+Math.round(dp)+' m D+':'')+' · '+nd+' faite'+(nd>1?'s':'')+(nl?', '+nl+' à venir':'');
}
function renderCal(){if(calM==='w')return renderWeek();
 const y=cal.getFullYear(),m=cal.getMonth();ensureMonth(y,m);
 $('monthT').textContent=cal.toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
 const acts=allActs(),evs=allEvs().filter(e=>e.cat!=='NOTE');
 let s='';['L','M','M','J','V','S','D'].forEach(d=>s+='<div class="wd">'+d+'</div>');
 const start=new Date(y,m,1);start.setDate(1-((start.getDay()+6)%7));
 for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);const iso=localISO(d);if(i>=35&&d.getMonth()!==m)break;
  const da=acts.filter(a=>a.d.slice(0,10)===iso),de=evs.filter(e=>e.d.slice(0,10)===iso);
  s+='<button type="button" class="day'+(d.getMonth()!==m?' out':'')+(iso===todayISO?' today':'')+'" data-d="'+iso+'" aria-pressed="'+(iso===selDay)+'" aria-label="'+esc(fr(iso,{weekday:'long',day:'numeric',month:'long'}))+'"><span class="n">'+d.getDate()+'</span>'+
   da.map(a=>'<span class="pill '+kind(a)+'">'+esc(kind(a)==='gym'?'Renfo':kind(a)==='other'?label(a):Math.round(a.km)+'k')+'</span>').join('')+
   de.filter(e=>!(da.some(a=>RUNT(a.type))&&isPlan(e))).map(e=>'<span class="pill plan'+(isHard(e.name)?' hard':'')+'">'+esc(shortEv(e))+'</span>').join('')+'</button>'}
 $('cal').innerHTML=s;
 // a day opens its week in the list view
 $('cal').querySelectorAll('.day').forEach(x=>x.onclick=()=>{wkStart=monday(x.dataset.d);document.querySelector('#calMode [data-m=w]').click()});
}
function renderDay(){
 $('dayT').textContent=fr(selDay,{weekday:'long',day:'numeric',month:'long'});
 const L=$('dayL');L.innerHTML='';
 const items=allActs().filter(a=>a.d.slice(0,10)===selDay).map(a=>['Fait · '+actLine(a),a.note||'Touche pour le détail',a]).concat(allEvs().filter(e=>e.d.slice(0,10)===selDay).map(e=>{const c=vsPlan(e,allActs().filter(a=>a.d.slice(0,10)===selDay));return['Prévu · '+(e.name||e.type)+(e.min?' · '+e.min+' min':''),(c?c+'\n\n':'')+(e.desc||'')]}));
 if(!items.length){const p=document.createElement('p');p.className='muted';p.style.margin='0';p.textContent='Rien ce jour-là.';L.appendChild(p)}
 items.forEach(([t,dsc,act])=>{const d=document.createElement(act?'button':'div');d.className='it'+(act?' tap':'');if(act){d.type='button';d.onclick=()=>openAct(act)}const b=document.createElement('b');b.textContent=t;d.appendChild(b);if(dsc){const p=document.createElement('p');p.textContent=dsc;d.appendChild(p)}L.appendChild(d)});
}
$('prevM').onclick=()=>{cal=new Date(cal.getFullYear(),cal.getMonth()-1,1);renderCal()};
$('nextM').onclick=()=>{cal=new Date(cal.getFullYear(),cal.getMonth()+1,1);renderCal()};

// ---------- one session in detail (data from intervals.icu) ----------
async function openAct(a){
 const B=$('actBody');B.innerHTML='';const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
 $('actT').textContent=label(a)+' · '+fr(a.d,{weekday:'long',day:'numeric',month:'long'});
 const run=RUNT(a.type)&&a.km>0,stats=[['Distance',run?String(a.km).replace('.',',')+' km':null],['Durée',fmt(a.min*60)],['Allure',run?pace(a.min,a.km)+'/km':null],['FC moy.',a.hr?a.hr+' bpm':null],['FC max',a.mhr?a.mhr+' bpm':null],['D+',a.dplus?a.dplus+' m':null],
  ['Charge',a.load??null],['Intensité',a.int?Math.round(a.int)+' %':null],['TRIMP',a.trimp?Math.round(a.trimp):null],['Cadence',a.cad?Math.round(a.cad*(a.cad<120?2:1))+' pas/min':null],['Foulée',a.stride?a.stride.toFixed(2)+' m':null],['Dérive cardiaque',a.dec!=null?a.dec.toFixed(1)+' %':null],['Calories',a.cal??null]].filter(x=>x[1]!=null);
 const g=el('div','agrid');stats.forEach(([k,v])=>{const c=el('div');c.append(el('span','src',k),el('b','',String(v)));g.append(c)});B.append(g);
 if(a.tz&&a.tz.some(x=>x>0)){const tot=a.tz.reduce((p,x)=>p+x,0),col=['#d9dbe3','#9fc2fb','#8fd8b5','#ffd98a','#ffc4a3','#f7a9a9','#e88'];
  const w=el('div','card0');w.append(el('h3','','Temps par zone FC'));a.tz.forEach((t,i)=>{if(!t)return;const r=el('div','zrow');r.append(el('span','','Z'+(i+1)));const bar=el('div','zbar');const f=el('i');f.style.width=(t/tot*100)+'%';f.style.background=col[i]||col[6];bar.append(f);r.append(bar,el('span','',fmt(t)));w.append(r)});B.append(w)}
 if(a.note)B.append(el('p','muted',a.note));
 const lp=el('div','card0');lp.append(el('h3','',a.laps>=5?'Répétitions':'Tours'));const tb=el('table','zt');lp.append(tb);tb.innerHTML='<tr><td class="muted">Chargement…</td></tr>';B.append(lp);
 const link=el('a','rb','Voir dans intervals.icu');link.href='https://intervals.icu/activities/'+encodeURIComponent(a.id);link.target='_blank';link.rel='noopener noreferrer';link.style.marginTop='12px';B.append(link);
 $('actSheet').showModal();
 try{const iv=await req('/activity/'+encodeURIComponent(a.id)+'/intervals',cfg);const L=(iv.icu_intervals||[]).filter(i=>i.distance>0&&i.moving_time>0);
  tb.innerHTML='<tr><th>#</th><th>Type</th><th>Dist.</th><th>Allure</th><th>FC</th></tr>'+L.map((i,n)=>'<tr><td>'+(n+1)+'</td><td>'+(i.type==='WORK'?'Effort':i.type==='RECOVERY'?'Récup':esc(i.type||''))+'</td><td>'+(i.distance>=1000?(i.distance/1000).toFixed(2).replace('.',',')+' km':Math.round(i.distance)+' m')+'</td><td>'+(run?fmt(i.moving_time/i.distance*1000):fmt(i.moving_time))+'</td><td>'+(i.average_heartrate?Math.round(i.average_heartrate):'–')+'</td></tr>').join('')||'<tr><td class="muted">Pas de tours.</td></tr>'}
 catch(e){tb.innerHTML='<tr><td class="muted">'+esc(e.message)+'</td></tr>'}
}
$('actClose').onclick=()=>$('actSheet').close();

// ---------- plan: rescale every future pace to the current VMA (paces scale with 1/VMA) ----------
const PLAN_VMA=16.2; // VMA the plan was written with (Dec 2026 reps)
// names carry paces as '· 3:30-3:52' without /km; scale those too, except the 4:00 race pace
const reName=(n,k)=>/4:00/.test(n)?n:n.replace(/(· (?:vise |fin à )?)(\d:\d\d)(?:-(\d:\d\d))?$/,(m,p,a,b)=>{const f=x=>fmt((+x.split(':')[0]*60+ +x.split(':')[1])*k);return p+f(a)+(b?'-'+f(b):'')});
const rePace=(l,k)=>/4:00\/km/.test(l)?l:l.replace(/(\d):(\d\d)(?=(?:-\d:\d\d)?\/km)/g,(m,a,b)=>fmt((+a*60+ +b)*k)); // sub-40 race pace stays 4:00
// same as upload_plan.py: replace the plan-* sessions in intervals.icu with plan.json from this site (planned workouts are never sent to the watch)
async function syncPlan(btn){const msg=$('syncMsg');if(!cfg){msg.textContent='Connecte intervals.icu d\'abord.';return}
 if(btn.dataset.ok!=='1'){btn.dataset.ok='1';btn.textContent='Confirmer : remplacer le plan dans intervals.icu';return}
 btn.disabled=true;msg.textContent='Mise à jour…';const a='/athlete/'+encodeURIComponent(cfg.id);
 // only today onwards: past sessions (done or skipped) stay as they are
 try{const plan=(await (await fetch('plan.json',{cache:'no-cache'})).json()).filter(e=>e.start_date_local.slice(0,10)>=todayISO),keep=new Set(plan.map(e=>e.external_id));
  const old=(await req(a+'/events?oldest='+todayISO+'&newest=2027-12-31',cfg)).filter(e=>(e.external_id||'').startsWith('plan-')&&!keep.has(e.external_id));
  for(const e of old)await req(a+'/events/'+encodeURIComponent(e.id),cfg,{method:'DELETE'}).catch(x=>{if(x.status!==404)throw x});
  const n=(await req(a+'/events/bulk?upsert=true',cfg,{method:'POST',body:JSON.stringify(plan)})).length;
  msg.textContent=n+' séances dans ton calendrier'+(old.length?', '+old.length+' anciennes retirées':'')+'.';D=await load(cfg);put(KC,D);render()}
 catch(e){msg.textContent=e.message}finally{btn.disabled=false;btn.dataset.ok='';btn.textContent='Mettre à jour le plan'}}
$('syncPlan').onclick=e=>syncPlan(e.currentTarget);
async function recalPlan(btn){const z=zones(),msg=$('recalMsg');if(!z||!cfg)return;
 if(btn.dataset.ok!=='1'){btn.dataset.ok='1';btn.textContent='Confirmer : mettre le plan à '+z.vma.toFixed(1).replace('.',',')+' km/h';return}
 btn.disabled=true;const evs=allEvs().filter(e=>isPlan(e)&&e.d.slice(0,10)>=todayISO);let n=0;msg.textContent='Mise à jour…';
 try{for(const e of evs){const m=(e.desc||'').match(/VMA réf\. ([\d.]+)/),k=(m?+m[1]:PLAN_VMA)/z.vma;if(Math.abs(k-1)<0.005)continue;
   const desc=(e.desc||'').replace(/\n\(allures calées sur VMA réf\. [\d.]+ km\/h\)$/,'').split('\n').map(l=>rePace(l,k)).join('\n')+'\n(allures calées sur VMA réf. '+z.vma.toFixed(1)+' km/h)';
   await req('/athlete/'+encodeURIComponent(cfg.id)+'/events/'+encodeURIComponent(e.id),cfg,{method:'PUT',body:JSON.stringify({description:desc,name:reName(e.name||'',k)})});e.desc=desc;e.name=reName(e.name||'',k);n++}
  msg.textContent=n?n+' séances mises à jour sur ta VMA de '+z.vma.toFixed(1).replace('.',',')+' km/h.':'Le plan est déjà calé sur ta VMA actuelle.';D=await load(cfg);put(KC,D);render()}
 catch(e){msg.textContent=e.message+(n?' ('+n+' séances déjà mises à jour)':'')}finally{btn.disabled=false;btn.dataset.ok='';btn.textContent='Recaler le plan sur ma VMA'}}

// ---------- estimated 10 km week by week: reps of each week, plus what this phone saw before ----------
function vmaWeeks(){const H_=get('vmaHist')||{},by={};
 allActs().forEach(a=>(a.reps||[]).forEach(r=>{if(typeof r==='object'&&r.t>0){const w=monday(a.d);(by[w]=by[w]||[]).push(r.m/r.t*3.6/(r.t<=75?1.06:r.t<=150?1.03:r.t<=330?0.97:0.92))}}));
 Object.entries(by).forEach(([w,v])=>{if(v.length>=4){v.sort((p,q)=>q-p);H_[w]=H_[w]||+v[Math.floor(v.length*0.2)].toFixed(2)}});
 const z=zones();if(z)H_[monday(todayISO)]=+z.vma.toFixed(2);put('vmaHist',H_);
 return Object.keys(H_).sort().map(d=>({d,ten:+(10/(H_[d]*0.9)*60).toFixed(1)}))}

// ---------- shoes: km from Strava on 21 Dec 2026, then each run goes to its shoe by type (road = Evo SL, trail = Genesis) ----------
const SHOES0=[{n:'Adidas Adizero Evo SL',t:'Run',lbl:'Route',km:599,from:'2026-12-21',max:800},{n:'Salomon S/Lab Genesis',t:'TrailRun',lbl:'Trail',km:333,from:'2026-12-21',max:700}];
function shoes(){const L=get('shoes2')||SHOES0,A=allActs(),k=(s,f)=>A.filter(a=>a.type===s.t&&f(a.d.slice(0,10))).reduce((p,a)=>p+a.km,0);
 // bank runs up to yesterday. shortcut: runs older than the loaded window are missed if the app isn't opened for that long
 L.forEach(s=>{if(!s.off){s.km=r1(s.km+k(s,d=>d>=s.from&&d<todayISO));s.from=todayISO}});put('shoes2',L);
 return L.map(s=>({...s,now:s.off?s.km:r1(s.km+k(s,d=>d===todayISO))}))}
function addShoe(n,t,km,max){const L=shoes().map(({now,...s})=>s);L.forEach(s=>{if(s.t===t)s.off=true}); // the new pair takes over this type's runs
 L.unshift({n,t,lbl:t==='TrailRun'?'Trail':'Route',km,from:todayISO,max});put('shoes2',L);renderShoes()}
function renderShoes(){const L=shoes();$('shoeList').innerHTML='';
 $('shoeAdd').onsubmit=e=>{e.preventDefault();const n=$('shN').value.trim(),km=+$('shKm').value||0,max=+$('shMax').value||700;if(!n)return;addShoe(n,$('shT').value,km,max);e.target.reset()};
 L.forEach((s,i)=>{const d=document.createElement('div');d.className='shoe';const top=document.createElement('div');top.className='row';const b=document.createElement('b');b.textContent=s.n;
  const t=document.createElement('span');t.className='rb';t.textContent=s.off?'Retirée':s.lbl;if(s.off){d.style.opacity='.55';const x=document.createElement('button');x.type='button';x.className='rb x';x.textContent='×';x.setAttribute('aria-label','Supprimer '+s.n);x.onclick=()=>{put('shoes2',shoes().map(({now,...q})=>q).filter((q,j)=>j!==i));renderShoes()};top.append(x)}const left=Math.max(0,Math.round(s.max-s.now));b.innerHTML='';b.append(s.n);const rem=document.createElement('div');rem.className='rem';rem.textContent=s.off?String(s.now).replace('.',',')+' km au total':s.now>=s.max?'à remplacer':'≈ '+left+' km restants';
  top.prepend(b,t);const bar=document.createElement('div');bar.className='bar';const f=document.createElement('i');f.style.width=Math.min(100,s.now/s.max*100)+'%';if(s.now>=s.max*0.9)f.style.background='var(--ivd)';bar.append(f);
  const p=document.createElement('p');p.className='src';p.style.margin='6px 0 0';p.textContent=String(s.now).replace('.',',')+' / '+s.max+' km'+(s.now<s.max&&s.now>=s.max*0.9?' · bientôt en fin de vie':'');
  d.append(top,rem,bar,p);$('shoeList').append(d)})}

// ---------- charts ----------
function chart(id,W,series,opt){
 const svg=$(id),tip=$(id.replace('Chart','Tip'));
 const draw=()=>{const w=svg.clientWidth,h=150,p=18;if(!w)return;svg.setAttribute('viewBox','0 0 '+w+' '+h);
  const all=series.flatMap(s=>W.map(x=>x[s.k]).filter(v=>v!=null));if(!all.length)return;
  let lo=Math.min(...all),hi=Math.max(...all);if(opt.band){lo=Math.min(lo,opt.band.m-opt.band.sd);hi=Math.max(hi,opt.band.m+opt.band.sd)}if(opt.zero)lo=0;if(opt.ref!=null){lo=Math.min(lo,opt.ref);hi=Math.max(hi,opt.ref)}
  const X=i=>p+i*(w-2*p)/Math.max(1,W.length-1),Y=v=>h-p-(v-lo)/(hi-lo||1)*(h-2*p);let s='';
  if(opt.ref!=null)s+='<line x1="'+p+'" x2="'+(w-p)+'" y1="'+Y(opt.ref)+'" y2="'+Y(opt.ref)+'" stroke="var(--ivd)" stroke-width="1.5" stroke-dasharray="5 4"/>';
  if(opt.band)s+='<rect x="'+p+'" width="'+(w-2*p)+'" y="'+Y(opt.band.m+opt.band.sd)+'" height="'+(Y(opt.band.m-opt.band.sd)-Y(opt.band.m+opt.band.sd))+'" fill="currentColor" opacity=".09"/>';
  for(const se of series){
   if(se.bar){const bw=Math.max(3,(w-2*p)/W.length-3);W.forEach((x,i)=>{if(x[se.k]!=null)s+='<rect x="'+(X(i)-bw/2)+'" y="'+Y(x[se.k])+'" width="'+bw+'" height="'+(Y(lo)-Y(x[se.k]))+'" rx="2" fill="'+(opt.low&&x[se.k]<opt.low?'var(--iv)':se.c)+'"/>'})}
   else{const d=W.map((x,i)=>x[se.k]==null?null:[X(i),Y(x[se.k])]).filter(Boolean).map((q,j)=>(j?'L':'M')+q[0].toFixed(1)+','+q[1].toFixed(1)).join('');s+='<path d="'+d+'" fill="none" stroke="'+se.c+'" stroke-width="2.5" stroke-linejoin="round"/>'}
  }
  s+='<line id="'+id+'X" y1="'+p+'" y2="'+(h-p)+'" stroke="currentColor" opacity="0"/>';svg.innerHTML=s;svg._X=X;svg._p=p;svg._w=w};
 svg._ro&&svg._ro.disconnect();const ro=new ResizeObserver(draw);ro.observe(svg);svg._ro=ro;draw();
 svg.onpointermove=svg.onpointerdown=e=>{const r=svg.getBoundingClientRect();const i=Math.max(0,Math.min(W.length-1,Math.round((e.clientX-r.left-svg._p)/((svg._w-2*svg._p)/Math.max(1,W.length-1)))));
  const l=$(id+'X');if(l){l.setAttribute('x1',svg._X(i));l.setAttribute('x2',svg._X(i));l.setAttribute('opacity','.35')}
  tip.textContent=fr(W[i].d)+' · '+series.map(se=>se.label+' '+(W[i][se.k]??'—')+(se.u||'')).join(' · ')};
}
// ---------- history range for the Forme tab ----------
let H=null,RANGE=42;
const RANGES=[['6 sem.',42],['3 mois',91],['1 an',365],['Tout',3650]];
async function setRange(d){RANGE=d;document.querySelectorAll('#range button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.d===d));
 if(d<=42||!cfg){H=null;drawCharts();return}
 $('rangeMsg').textContent='Chargement de l\'historique…';const from=addDays(todayISO,-d+1),q='?oldest='+from+'&newest='+todayISO;
 try{const [w,a]=await Promise.all([api('/wellness'+q,cfg),api('/activities'+q,cfg)]);H={w:w.map(mapW),a:a.map(mapAct)};$('rangeMsg').textContent='';drawCharts()}
 catch(e){$('rangeMsg').textContent=e.message}}
$('range').innerHTML=RANGES.map(([l,d])=>'<button type="button" data-d="'+d+'" aria-pressed="'+(d===42)+'">'+l+'</button>').join('');
$('range').querySelectorAll('button').forEach(b=>b.onclick=()=>setRange(+b.dataset.d));
// Forme is split in sections so it isn't one endless scroll
const FSUB={recup:['f-hrv','f-sleep','f-rhr','f-load'],course:['f-km','f-dp','f-ten','f-vo2','gap'],hist:['f-hist','f-all']};
function formSub(k){document.querySelectorAll('#fsub button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.s===k));
 Object.entries(FSUB).forEach(([g,ids])=>ids.forEach(id=>{const c=$(id);if(c)c.hidden=g!==k}));scrollTo(0,0)}
$('fsub').querySelectorAll('button').forEach(b=>b.onclick=()=>formSub(b.dataset.s));formSub('recup');
const LBL={hrv:'HRV (ms)',rhr:'FC repos (bpm)',sleepH:'Sommeil (h)',sleepScore:'Score sommeil',sleepQuality:'Qualité sommeil',avgSleepingHR:'FC nuit (bpm)',ctl:'Forme (CTL)',atl:'Fatigue (ATL)',rampRate:'Progression charge',vo2max:'VO2 max',spO2:'SpO2 (%)',respiration:'Respiration (/min)',steps:'Pas',stress:'Stress',readiness:'Readiness',weight:'Poids (kg)',soreness:'Courbatures',fatigue:'Fatigue ressentie',mood:'Humeur',motivation:'Motivation',injury:'Blessure',hrvSDNN:'HRV SDNN',baevskySI:'Indice de stress'};
// allures & zones card (Réglages), with the plan recalibration button
function renderZones(){
 const z=zones();$('zones').innerHTML=z?'<h3>Tes allures et zones</h3><div class="big">'+z.vma.toFixed(1).replace('.',',')+' <small>km/h de VMA · 10 km estimé ~'+fmt(z.ten)+'</small></div><table class="zt"><tr><th>Zone</th><th>Allure /km</th><th>FC</th></tr>'+z.rows.map(r=>'<tr><td>'+esc(r[0])+'</td><td>'+esc(r[1])+'</td><td>'+esc(r[2])+'</td></tr>').join('')+'</table><p class="src">VMA estimée sur tes '+z.n+' dernières répétitions de fractionné, mise à jour à chaque séance. SV2 = FC seuil d\'intervals.icu, SV1 = 72 % de ta FC de réserve. Estimations : un test d\'effort reste plus précis.</p>':'<h3>Tes zones</h3><p class="muted">Pas encore assez de fractionné enregistré pour estimer tes allures.</p>';
 if(z){$('zones').insertAdjacentHTML('beforeend','<p class="src" style="margin:4px 0 0">'+(z.src==='test'?'VMA tirée de ton test 5 km.':'Après ton test 5 km, la VMA sera tirée de ton chrono.')+'</p><button type="button" id="recal" style="width:100%;margin-top:10px">Recaler le plan sur ma VMA</button><p class="msg" id="recalMsg"></p>');$('recal').onclick=e=>recalPlan(e.currentTarget)}
}
function drawCharts(){
 const W=H?H.w:D.wellness,AC=H?H.a:allActs();
 if(S.lh)$('hrvBig').innerHTML=S.lh.hrv+' <small>ms · normale '+Math.round(S.h.m-S.h.sd)+'–'+Math.round(S.h.m+S.h.sd)+'</small>';
 if(S.ls)$('sleepBig').innerHTML=String(S.ls.sleepH).replace('.',',')+' h <small>· moyenne '+S.s.m.toFixed(1).replace('.',',')+' h</small>';
 if(S.lr)$('rhrBig').innerHTML=S.lr.rhr+' bpm <small>· moyenne '+Math.round(S.r.m)+'</small>';
 if(S.ll)$('loadBig').innerHTML=Math.round(S.ll.ctl)+' <small>forme · fatigue '+Math.round(S.ll.atl)+'</small>';
 chart('hrvChart',W,[{k:'hrv',c:'var(--accd)',label:'HRV',u:' ms'}],{band:S.h});
 chart('sleepChart',W,[{k:'sleepH',c:'var(--run)',label:'Sommeil',u:' h',bar:1}],{zero:1,low:6});
 chart('rhrChart',W,[{k:'rhr',c:'var(--accd)',label:'FC repos',u:' bpm'}],{band:S.r});
 chart('loadChart',W,[{k:'ctl',c:'var(--accd)',label:'Forme'},{k:'atl',c:'var(--iv)',label:'Fatigue'}],{zero:1});
 const V=W.filter(x=>x.vo2max);if(V.length){$('vo2Big').innerHTML=V[V.length-1].vo2max+' <small>ml/kg/min · '+(V.length>1?(V[V.length-1].vo2max-V[0].vo2max>=0?'+':'')+(V[V.length-1].vo2max-V[0].vo2max)+' depuis le '+esc(fr(V[0].d)):'')+'</small>';chart('vo2Chart',V,[{k:'vo2max',c:'var(--accd)',label:'VO2 max'}],{})}
 const nW=Math.min(Math.ceil(RANGE/7),Math.ceil((new Date(todayISO)-new Date((AC[0]||{d:todayISO}).d.slice(0,10)))/6048e5)+1,520),K=[];for(let i=nW-1;i>=0;i--){const m=addDays(monday(todayISO),-7*i);const wk=AC.filter(a=>monday(a.d)===m);K.push({d:m,km:r1(wk.filter(a=>RUNT(a.type)).reduce((s,a)=>s+a.km,0)),dp:Math.round(wk.filter(a=>RUNT(a.type)||a.type==='Hike').reduce((s,a)=>s+(a.dplus||0),0))})}
 $('kmBig').innerHTML=String(K[K.length-1].km).replace('.',',')+' km <small>cette semaine'+(()=>{const p=K.slice(0,-1).filter(x=>x.km>0);return p.length?' · moy. '+(p.reduce((s,x)=>s+x.km,0)/p.length).toFixed(0)+' km':''})()+'</small>';chart('kmChart',K,[{k:'km',c:'var(--run)',label:'Semaine',u:' km',bar:1}],{zero:1});
 $('dpBig').innerHTML=K[K.length-1].dp+' m <small>cette semaine'+(()=>{const p=K.slice(0,-1).filter(x=>x.dp>0);return p.length?' · moy. '+Math.round(p.reduce((s,x)=>s+x.dp,0)/p.length)+' m':''})()+'</small>';chart('dpChart',K,[{k:'dp',c:'var(--trail)',label:'Semaine',u:' m',bar:1}],{zero:1});

 $('allT').innerHTML='<tr><th>Mesure</th><th>Dernière valeur</th><th>Date</th></tr>'+Object.keys(LBL).map(k=>{for(let i=W.length-1;i>=0;i--)if(W[i][k]!=null)return'<tr><td>'+LBL[k]+'</td><td>'+esc(W[i][k])+'</td><td>'+esc(fr(W[i].d))+'</td></tr>';return''}).join('');

 const T=vmaWeeks();$('tenBig').innerHTML=T.length?fmt(T[T.length-1].ten*60)+' <small>estimé sur 10 km · objectif 40:00</small>':'—';
 if(T.length>1)chart('tenChart',T,[{k:'ten',c:'var(--accd)',label:'10 km estimé',u:' min'}],{ref:40});else $('tenTip').textContent='La courbe se remplit semaine après semaine.';
 renderShoes();
 const B=D.best||{},t=240,pk=d=>B[d]/(d/1000);
 const rows=[['Objectif sub 40',t,'var(--iv)']].concat([['400','Meilleur 400 m'],['1000','Meilleur 1 km'],['5000','Meilleur 5 km']].filter(r=>B[r[0]]).map(r=>[r[1],pk(r[0]),'var(--run)']));
 $('gap').innerHTML='<h3>Allure au km</h3>'+rows.map(r=>'<div class="r"><span>'+esc(r[0])+'</span><div class="t"><i style="width:'+Math.min(100,t/r[1]*100)+'%;background:'+r[2]+'"></i></div><b>'+fmt(r[1])+'</b></div>').join('')+(B['1000']?'<p class="src">Meilleurs efforts continus sur 90 jours, mesurés par intervals.icu. Tes répétitions de fractionné, plus rapides, sont dans le calendrier.</p>':'');
}

// ---------- coach hand-off ----------
function ctx(){
 const W=D?D.wellness:[],A=allActs().filter(a=>a.d.slice(0,10)>=addDays(todayISO,-28)).sort((p,q)=>p.d<q.d?-1:1),P=allEvs().filter(e=>e.d.slice(0,10)>=todayISO&&e.d.slice(0,10)<=addDays(todayISO,7));
 return 'Tu es mon coach de course à pied. Réponds en français, tutoiement, concret et bref. Le plan est 100 % course ; je fais du renfo à côté (haltères, calisthénie…), noté sans détail dans mes séances : tiens-en compte pour la fatigue.\n'+
 'Objectifs : 10 km en moins de 40 min, course en février-mars (date pas encore fixée), test chrono prévu le '+GOALS.d10+'. Puis le 90 km du Mont-Blanc le '+GOALS.dmb+' (92 km, 6330 m D+, départ 4h45) : on augmentera le volume après février.\n'+
 'Règles : jamais deux séances intenses de suite ; HRV sous ma normale, FC repos au-dessus, sommeil court → facile ou repos ; 80 % du volume en facile. Sois honnête si l\'objectif est trop ambitieux. Douleur qui dure → kiné.\n'+
 'Gabarit : '+ATHLETE.cm+' cm, '+((()=>{const w=(D?D.wellness:[]).filter(x=>x.weight);return w.length?w[w.length-1].weight:ATHLETE.kg})())+' kg. Homme.\n'+
 'Montre : Garmin Forerunner 255. VO2 max montre : '+(vo2()||'inconnue')+'.\n'+zonesText()+'\n'+
 'IMPORTANT : l\'allure moyenne d\'une séance de fractionné inclut échauffement et récupérations. Juge mon niveau sur les répétitions (reps : distance@allure) et les meilleurs efforts.\n'+
 'Aujourd\'hui : '+todayISO+'. Normale HRV '+Math.round(S.h?S.h.m:0)+' ± '+Math.round(S.h?S.h.sd:0)+' ms, FC repos moyenne '+Math.round(S.r?S.r.m:0)+', sommeil moyen '+(S.s?S.s.m.toFixed(1):'?')+' h.\n'+
 'Récupération et forme 14 j (JSON : hrv, rhr = FC repos, sleepH, ctl = forme, atl = fatigue, plus tout ce que la montre fournit) : '+JSON.stringify(W.slice(-14))+'\n'+
 'Séances 4 semaines (JSON ; iv = blocs détectés, reps = répétitions, tz = secondes par zone FC, int = intensité, load = charge) : '+JSON.stringify(A.map(a=>({d:a.d.slice(0,10),k:label(a),km:a.km||undefined,min:a.min,hr:a.hr||undefined,load:a.load||undefined,int:a.int||undefined,dplus:a.dplus||undefined,tz:a.tz||undefined,iv:a.iv||undefined,reps:a.reps?a.reps.map(r=>typeof r==='string'?r:r.m+'m@'+fmt(r.t/r.m*1000)+'/km'+(r.hr?' '+r.hr+'bpm':'')):undefined,note:a.note||undefined})))+'\n'+
 'Plan prévu 7 j (JSON) : '+JSON.stringify(P.map(e=>({d:e.d.slice(0,10),n:e.name,desc:e.desc})))+'\n'+
 'Chaussures (km) : '+shoes().map(x=>x.n+' ('+x.lbl.toLowerCase()+') '+x.now).join(', ')+'\n'+
 'Meilleurs efforts course 90 j (secondes) : '+JSON.stringify(D?D.best:{})+'\n';
}
async function handoff(text){
 try{await navigator.clipboard.writeText(text);$('askMsg').textContent='Copié. Dans Claude : colle, puis envoie.'}
 catch(e){$('askMsg').textContent='Copie impossible ici.';return}
 location.href='https://claude.ai/new';
}
$('askPlan').onclick=()=>handoff(ctx()+'\nRegarde la séance prévue aujourd\'hui et dis-moi si je la fais telle quelle, si je l\'adapte ou si je la remplace, au vu de TOUTES mes données (HRV, FC repos, sommeil, VO2 max, charge et séances récentes). Donne la séance finale : durée, étapes avec allures min/km ou FC, et 2 phrases de pourquoi qui citent mes chiffres.');
$('ask').addEventListener('submit',e=>{e.preventDefault();const q=$('q').value.trim();if(q)handoff(ctx()+'\nMa question : '+q)});

// ---------- app icon ----------
// iOS only reads the icon when the app is added to the home screen, from Safari, whose storage is separate
// from the installed app: so the choice travels in the install link (?icon=...).
const ICONS=['proA','proB','proC','proD','proE','proF','proG','proH'];
const qIcon=new URLSearchParams(location.search).get('icon');if(ICONS.includes(qIcon))put('icon',qIcon);
const installUrl=n=>location.origin+location.pathname+'?icon='+n;
function setIcon(n){if(!ICONS.includes(n))n='proA';document.querySelector('link[rel=apple-touch-icon]').href='icons/'+n+'-180.png';document.querySelector('link[rel=manifest]').href='icons/manifest-'+n+'.webmanifest';put('icon',n);
 $('icons').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.i===n));$('iconUrl').textContent=installUrl(n)}
$('icons').innerHTML=ICONS.map(n=>'<button type="button" data-i="'+n+'" aria-label="Icône '+n.slice(3)+'"><img src="icons/'+n+'-180.png" alt=""></button>').join('');
$('icons').querySelectorAll('button').forEach(b=>b.onclick=()=>setIcon(b.dataset.i));setIcon(get('icon'));
$('copyIcon').onclick=async()=>{try{await navigator.clipboard.writeText($('iconUrl').textContent);$('copyIcon').textContent='Lien copié ✓'}catch(e){$('copyIcon').textContent='Copie impossible : recopie le lien'}};

// ---------- renfo: one tap, saved in intervals.icu as a manual activity (tap again to remove) ----------
const renfoToday=n=>allActs().find(a=>a.type==='WeightTraining'&&a.d.slice(0,10)===todayISO&&a.name===n);
$('renfoBtn').onclick=()=>{const b=$('renfoBox'),o=b.hidden;b.hidden=!o;$('renfoBtn').setAttribute('aria-expanded',o)};
function renderRenfo(){const on=allActs().filter(a=>a.type==='WeightTraining'&&a.d.slice(0,10)===todayISO).map(a=>a.name||'Renfo');document.querySelectorAll('#renfo button').forEach(b=>b.setAttribute('aria-pressed',!!renfoToday(b.dataset.r)));
 const rb=$('renfoBtn');rb.textContent=on.length?'✓ Renfo':'+ Renfo';rb.classList.toggle('on',!!on.length);
 $('renfoState').textContent=on.length?'✓ Noté aujourd\'hui : '+on.map(n=>n==='Renfo'?'renfo':n.toLowerCase()).join(', ')+'. Re-tape pour retirer.':'Rien de noté aujourd\'hui. Un tap pour ajouter ta séance.'}
// add or remove today's strength session named n in intervals.icu
async function toggleRenfo(n,msg,desc){if(!cfg){msg.textContent='Connecte intervals.icu dans Réglages.';return}const ex=renfoToday(n);msg.textContent=ex?'Suppression…':'Enregistrement…';
 try{if(ex)await req('/activity/'+encodeURIComponent(ex.id),cfg,{method:'DELETE'}).catch(e=>{if(e.status!==404)throw e}); // 404: already gone
  else await api('/activities/manual',cfg,{method:'POST',body:JSON.stringify({type:'WeightTraining',name:n,description:desc||undefined,start_date_local:todayISO+'T18:00:00',moving_time:2700,external_id:'renfo-'+todayISO+'-'+n})});
  D=await load(cfg);put(KC,D);render();msg.textContent=ex?n+' retiré.':n+' noté pour aujourd\'hui.'}
 catch(e){msg.textContent=e.message}}
document.querySelectorAll('#renfo button').forEach(b=>b.onclick=async()=>{b.disabled=true;await toggleRenfo(b.dataset.r,$('renfoMsg'));b.disabled=false});

// ---------- reels library: links only, kept on this phone (videos stay on Instagram) ----------
const KR='reels',CATS=['Calisthénie','Haltères','Gainage','Mobilité','Haut du corps','Jambes','Autre'];let reels=get(KR)||[],rCat='';
const okUrl=u=>{try{const x=new URL(u);return x.protocol==='https:'}catch(e){return false}};
$('rCat').innerHTML=CATS.map(c=>'<option>'+c+'</option>').join('');
function renderReels(){
 const used=CATS.filter(c=>reels.some(r=>r.c===c));if(rCat&&!used.includes(rCat))rCat='';
 $('rFilter').innerHTML=['',...used].map(c=>'<button type="button" data-c="'+esc(c)+'" aria-pressed="'+(c===rCat)+'">'+esc(c||'Toutes')+'</button>').join('');
 $('rFilter').querySelectorAll('button').forEach(b=>b.onclick=()=>{rCat=b.dataset.c;renderReels()});
 const list=reels.filter(r=>!rCat||r.c===rCat);$('rCount').textContent=list.length+' séance'+(list.length>1?'s':'');
 const L=$('rList');L.innerHTML='';if(!list.length){L.innerHTML='<p class="muted" style="margin:8px 0 0">Aucun reel pour l\'instant. Colle un lien ci-dessus.</p>';return}
 list.forEach(r=>{const d=document.createElement('div');d.className='reel'+(r.id===rPick?' pick':'');
  // thumbnail: Instagram's own embed, shrunk and cropped to the video (no download, no API key)
  const th=document.createElement('a');th.href=r.u;th.target='_blank';th.rel='noopener noreferrer';th.className='rthumb';th.setAttribute('aria-label','Ouvrir '+r.n);
  const emb=embedUrl(r.u);if(emb){const f=document.createElement('iframe');f.src=emb;f.loading='lazy';f.tabIndex=-1;f.setAttribute('aria-hidden','true');f.setAttribute('sandbox','allow-scripts allow-same-origin');th.append(f)}else th.textContent='▶';
  const t=document.createElement('div');const b=document.createElement('b');b.textContent=r.n;const m=document.createElement('span');m.className='src';m.textContent=r.c+(r.last?' · fait le '+fr(r.last):'');t.append(b,m);
  const row=document.createElement('div');row.className='rrow';const btn=(l,fn,cls)=>{const x=document.createElement('button');x.type='button';x.textContent=l;x.className='rb'+(cls?' '+cls:'');x.onclick=fn;row.append(x);return x};
  const a=document.createElement('a');a.href=r.u;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Ouvrir';a.className='rb';row.append(a);
  btn('Modifier',()=>{rEdit=r.id;$('rUrl').value=r.u;$('rName').value=r.n;$('rCat').value=r.c;$('rSubmit').textContent='Enregistrer les modifications';$('rCancel').hidden=false;$('rAddBox').open=true;$('rAdd').scrollIntoView({block:'center'})});
  btn('✕',()=>{if(rEdit===r.id)endEdit();reels=reels.filter(y=>y!==r);put(KR,reels);renderReels()},'x').setAttribute('aria-label','Supprimer '+r.n);
  t.append(row);d.append(th,t);L.append(d)})
}
let rPick=null,rEdit=null;
// Instagram post/reel links have an /embed/ page we can show in a frame
const embedUrl=u=>{try{const x=new URL(u),m=x.pathname.match(/^\/(reel|reels|p|tv)\/([\w-]+)/);return /(^|\.)instagram\.com$/.test(x.hostname)&&m?'https://www.instagram.com/'+(m[1]==='reels'?'reel':m[1])+'/'+m[2]+'/embed/':null}catch(e){return null}};
function endEdit(){rEdit=null;$('rSubmit').textContent='Ajouter';$('rCancel').hidden=true;$('rUrl').value='';$('rName').value=''}
$('rCancel').onclick=endEdit;
$('rAdd').addEventListener('submit',e=>{e.preventDefault();const u=$('rUrl').value.trim(),n=$('rName').value.trim();
 if(!okUrl(u)){$('rMsg').textContent='Colle un lien qui commence par https://';return}
 const it=reels.find(r=>r.id===rEdit);if(it){it.u=u;it.n=n||it.n;it.c=$('rCat').value;$('rMsg').textContent='Modifié.'}else{reels.unshift({id:Date.now(),u,n:n||'Séance '+(reels.length+1),c:$('rCat').value});$('rMsg').textContent='Ajouté.'}
 put(KR,reels);endEdit();renderReels()});
$('rRand').onclick=()=>{const list=reels.filter(r=>!rCat||r.c===rCat);if(!list.length)return;
 // favour the ones done least recently
 const p=list.slice().sort((a,b)=>(a.last||'')<(b.last||'')?-1:1).slice(0,Math.max(1,Math.ceil(list.length/2)));rPick=p[Math.floor(Math.random()*p.length)].id;renderReels();$('rList').querySelector('.pick')?.scrollIntoView({block:'center'})};
renderReels();

// ---------- settings ----------
$('editCfg').onclick=()=>{$('cfg').hidden=false;$('editCfg').hidden=true};
$('cfg').addEventListener('submit',async e=>{e.preventDefault();const c={id:$('aid').value.replace(/\s/g,'').toLowerCase(),key:$('akey').value.replace(/\s/g,'')};$('setupMsg').textContent='Connexion…';
 try{D=await load(c);cfg=c;put(KS,c);put(KC,D);$('akey').value='';$('setupMsg').textContent='Connecté ('+c.id+'). Ta clé reste sur ce téléphone.';render();show('today')}catch(err){$('setupMsg').textContent=err.message}});
$('wipe').onclick=()=>{[KS,KC,'icu-cache','icu-cfg'].forEach(k=>{try{localStorage.removeItem(k)}catch(e){}});location.reload()};

// ---------- boot: cached data first, then live ----------
(async()=>{
 // ask the browser not to evict the key (iOS can clear a site's storage after days without use unless it is persistent)
 try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
 D=get(KC);if(D)render();
 if(!cfg){$('readyT').textContent='Non connecté';show('set');return}
 $('aid').value=cfg.id;$('setupMsg').textContent='Connecté ('+cfg.id+'). Ta clé reste sur ce téléphone.';$('cfg').hidden=true;$('editCfg').hidden=false;
 try{D=await load(cfg);put(KC,D);render()}
 catch(err){$('pulled').textContent=(D?'Hors ligne · données de '+new Date(D.pulled).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+'. ':'')+err.message}
})();
// live data on every open, including when the app comes back from the background
const refresh=async()=>{if(document.visibilityState==='visible'&&cfg&&D&&Date.now()-new Date(D.pulled)>60e3){$('pulled').textContent='Mise à jour…';try{D=await load(cfg);put(KC,D);render()}catch(e){$('pulled').textContent='Hors ligne · '+e.message}}};
document.addEventListener('visibilitychange',refresh);addEventListener('pageshow',refresh);
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
// pull to refresh: drag down from the top and release. A reload fetches fresh app files (network-first SW) and fresh data
{const ind=$('ptr'),arc=$('ptrArc'),T=120;let y0=null,dy=0;
 addEventListener('touchstart',e=>{y0=scrollY<=0&&!document.querySelector('dialog[open]')?e.touches[0].clientY:null;dy=0;ind.classList.remove('back')},{passive:true});
 addEventListener('touchmove',e=>{if(y0==null)return;dy=e.touches[0].clientY-y0;const p=Math.max(0,Math.min(1,dy/T));
  ind.style.transform='translate(-50%,'+Math.min(Math.max(dy,0)*.55,86)+'px) rotate('+p*200+'deg)';arc.style.strokeDashoffset=75.4*(1-p);ind.classList.toggle('go',dy>T)},{passive:true});
 addEventListener('touchend',()=>{if(y0==null)return;y0=null;if(dy>T){ind.classList.add('spin');ind.style.transform='translate(-50%,70px)';setTimeout(()=>location.reload(),250)}else{ind.classList.add('back');ind.style.transform='';ind.classList.remove('go')}},{passive:true})}
}
