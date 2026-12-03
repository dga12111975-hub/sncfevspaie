
(function(){
'use strict';
var $=function(s,r){return (r||document).querySelector(s)};
var $$=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
var pad=function(n){return String(n).padStart(2,'0')};
var MONTHS=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
var MON=['Jan','Fév','Mars','Avr','Mai','Juin','Juil','Août','Sept','Oct','Nov','Déc'];
var DOWS=['dim','lun','mar','mer','jeu','ven','sam'];
var CODES=['J','MN1','N','ASTR','TC','C','1/2C','CSUP','RU','RUSUP','RP','RD','RN','F','MAL','GR','Form'];
var CAT={J:'work',MN1:'work',N:'work',ASTR:'work',TC:'work',C:'leave','1/2C':'leave',CSUP:'leave',RU:'rest',RUSUP:'rest',RP:'rest',RD:'rest',RN:'rest',F:'hol',MAL:'abs',GR:'abs',Form:'form'};
var TIPS={J:'Jour',N:'Nuit',C:'Congé','1/2C':'Demi-congé',F:'Férié',MAL:'Maladie',GR:'Grève',Form:'Formation'};
var FIELDS=[
 {k:'j',l:'J'},{k:'panier',l:'Panier'},{k:'n',l:'N'},{k:'repas',l:'Repas'},{k:'ta',l:'Taux A'},{k:'tb',l:'Taux B'},
 {k:'astA',l:'Astr A'},{k:'astB',l:'Astr B'},{k:'agttx',l:'AgTTx'},{k:'pa',l:'PA'},{k:'tc',l:'TC'},{k:'rn',l:'RN'},{k:'vesa',l:'VE/SA'}
];
/* lignes de paie : f = quantité tirée de la saisie des jours, manual = saisie à la main */
var LINES=[
 {k:'repas',l:'Repas',f:'repas'},
 {k:'panier',l:'Panier',f:'panier'},
 {k:'astA',l:'Astreinte taux A',f:'astA'},
 {k:'astB',l:'Astreinte taux B',f:'astB'},
 {k:'hs',l:'Horaire de sortie',manual:1},
 {k:'sortie',l:'Sortie',manual:1},
 {k:'ta',l:'Conduite taux A',f:'ta'},
 {k:'tb',l:'Conduite taux B',f:'tb'},
 {k:'agttx',l:'Indemnité train travaux',f:'agttx'},
 {k:'manoeuvre',l:'Manœuvre',manual:1},
 {k:'n',l:'Nuit M-1',f:'n'},
 {k:'nuitsup',l:'Supplémentaire nuit LQ4',manual:1},
 {k:'complete',l:'Complète',manual:1},
 {k:'vesa',l:'VE/SA',f:'vesa'}
];
var DEF_RATES={repas:21.10,panier:16.23,astA:19.84,astB:98.19,hs:4.65,sortie:11.93,ta:4.86,tb:10.38,agttx:13.81,manoeuvre:1.02,n:35,nuitsup:10.80,complete:72.28,vesa:40};
var DEF_BASE=2089.83;
var CFG={rates:Object.assign({},DEF_RATES),base:DEF_BASE};
var S={year:2027,tab:'planning',month:0,payMonth:0,days:{},pay:{}};
var ENV={me:null,admin:false,signup:false};
var USERS=[],resetTarget=null;
function clone(o){return JSON.parse(JSON.stringify(o))}
function typing(){var a=document.activeElement;return !!(a&&/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)&&a.closest&&a.closest('main'))}
function setSync(t){var e=$('#sync');e.textContent=t||'';e.classList.toggle('wait',/…$/.test(t||''))}
function notice(msg,btns){$('#notice').hidden=!msg;$('#notice-msg').textContent=msg||'';var b=$('#notice-btns');b.textContent='';
  (btns||[]).forEach(function(x){var e=document.createElement('button');e.type='button';e.className='btn';e.textContent=x.t;e.addEventListener('click',x.f);b.appendChild(e)})}
function busy(on){document.body.classList.toggle('busy',!!on)}

/* appels au serveur */
function api(method,url,body){
  return fetch(url,{method:method,credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'evs'},body:body===undefined?undefined:JSON.stringify(body)})
  .then(function(r){return r.json().catch(function(){return {}}).then(function(j){
    if(!r.ok){var e=new Error(j.error||'Erreur du serveur.');e.status=r.status;throw e}return j})},
  function(){var e=new Error('Serveur injoignable.');e.status=0;throw e})}

/* enregistrement des saisies */
var rev=0,savedRev=0,saving=false,timer=null,loaded=false;
function touch(){rev++;setSync('Enregistrement…');clearTimeout(timer);timer=setTimeout(flush,700)}
function flush(){
  clearTimeout(timer);
  if(saving){timer=setTimeout(flush,300);return Promise.resolve()}
  if(!ENV.me||!loaded||rev===savedRev)return Promise.resolve();
  var r=rev,y=S.year,okSave=true;saving=true;
  return api('PUT','/api/year/'+y,{days:S.days,pay:S.pay}).then(function(){savedRev=r;setSync('Enregistré')},function(e){
    okSave=false;if(e.status===401){showLogin('Votre session a expiré. Reconnectez-vous.')}else{setSync('Échec, nouvel essai…')}})
  .then(function(){saving=false;if(ENV.me&&rev!==savedRev)timer=setTimeout(flush,okSave?300:5000)})}
function renderCurrent(){show(S.tab)}
function loadYear(){
  clearTimeout(timer);S.days={};S.pay={};rev=savedRev=0;loaded=false;busy(true);setSync('Chargement…');renderCurrent();
  var y=S.year;
  return api('GET','/api/year/'+y).then(function(d){
    if(y!==S.year)return;S.days=d.days||{};S.pay=d.pay||{};loaded=true;busy(false);setSync('Enregistré');renderCurrent()},
  function(e){busy(false);if(e.status===401)showLogin('Votre session a expiré. Reconnectez-vous.');
    else{setSync('Hors connexion');notice('Impossible de joindre le serveur.',[{t:'Réessayer',f:function(){notice('');loadYear()}}])}})}
function changeYear(d){flush().then(function(){S.year+=d;$('#y-val').textContent=S.year;loadYear()})}
function refreshQuiet(){
  if(!ENV.me||!loaded||rev!==savedRev||saving||typing())return;var y=S.year;
  api('GET','/api/year/'+y).then(function(d){
    if(y!==S.year||rev!==savedRev||typing())return;var nd=d.days||{},np=d.pay||{};
    if(JSON.stringify(nd)!==JSON.stringify(S.days)||JSON.stringify(np)!==JSON.stringify(S.pay)){S.days=nd;S.pay=np;renderCurrent()}},function(){})}
document.addEventListener('visibilitychange',function(){if(document.hidden)flush();else refreshQuiet()});

/* tarifs communs */
var cfgTimer=null;
function setCfg(d){CFG.rates=Object.assign({},DEF_RATES,d.rates||{});if(typeof d.base==='number')CFG.base=d.base}
function admStatus(t){$('#adm-status').textContent=t}
function saveCfg(){admStatus('Enregistrement…');clearTimeout(cfgTimer);cfgTimer=setTimeout(function(){
  api('PUT','/api/config',{rates:CFG.rates,base:CFG.base}).then(function(){admStatus('Tarifs enregistrés pour tous les comptes.')},
    function(e){admStatus(e.message)})},700)}

/* connexion */
function loginMsg(t,err){var m=$('#lg-msg');m.textContent=t||'';m.classList.toggle('err',!!err)}
var signupMode=false;
function setSignup(on){signupMode=on;$('#login-title').textContent=on?'Créer un compte':'Connexion';
  $('#lg-submit').textContent=on?'Créer mon compte':'Se connecter';
  $('#lg-toggle').textContent=on?'J\'ai déjà un compte':'Créer un compte';
  $('#lg-pass').autocomplete=on?'new-password':'current-password';loginMsg('')}
function showLogin(msg){
  ENV.me=null;ENV.admin=false;loaded=false;rev=savedRev=0;S.days={};S.pay={};clearTimeout(timer);busy(false);
  ['#plan','#stats','#mt','#m-totals','#pay-sum','#pay-detail','#adm-rates','#adm-members'].forEach(function(q){$(q).innerHTML=''});
  $$('#app input,#app textarea').forEach(function(i){i.value=''});USERS=[];
  $('#app').hidden=true;$('#tabs').hidden=true;$('#who').hidden=true;$('.year').hidden=true;$('#v-login').hidden=false;notice('');
  $('#lg-pass').value='';setSignup(false);$('#lg-toggle').hidden=!ENV.signup;
  if(msg)loginMsg(msg,false)}
function showApp(){
  $('#v-login').hidden=true;$('#app').hidden=false;$('#tabs').hidden=false;$('#who').hidden=false;$('.year').hidden=false;
  $('#who-name').textContent=ENV.me.email;$('#who-role').hidden=!ENV.admin;$('#t-admin').hidden=!ENV.admin}
function bootApp(){
  return api('GET','/api/me').then(function(me){
    ENV.me=me;ENV.admin=me.role==='admin';showApp();
    return api('GET','/api/config').then(setCfg,function(){}).then(loadYear)},
  function(e){showLogin(e.status===0?e.message:'');if(e.status===0)loginMsg(e.message,true)})}

/* comptes (administrateur) */
function fd(x){var d=x?new Date(x):null;return d&&!isNaN(d)?d.toLocaleDateString('fr-FR'):'·'}
function loadUsers(){return api('GET','/api/users').then(function(d){USERS=d.users||[];renderMembers()},function(e){$('#adm-msg').textContent=e.message})}

/* dates */
function dim(y,m){return new Date(Date.UTC(y,m+1,0)).getUTCDate()}
function dow(y,m,d){return new Date(Date.UTC(y,m,d)).getUTCDay()}
function isoWeek(y,m,d){var t=new Date(Date.UTC(y,m,d));var day=(t.getUTCDay()+6)%7;t.setUTCDate(t.getUTCDate()-day+3);
  var ft=new Date(Date.UTC(t.getUTCFullYear(),0,4));return 1+Math.round(((t-ft)/864e5-3+((ft.getUTCDay()+6)%7))/7)}
function iso(y,m,d){return y+'-'+pad(m+1)+'-'+pad(d)}
function easter(y){var a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),
  h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),
  mo=Math.floor((h+l-7*m+114)/31),da=((h+l-7*m+114)%31)+1;return new Date(Date.UTC(y,mo-1,da))}
var holCache={};
function hols(y){if(holCache[y])return holCache[y];var h={},e=easter(y);
  function add(dt,n){h[iso(dt.getUTCFullYear(),dt.getUTCMonth(),dt.getUTCDate())]=n}
  function off(n){return new Date(e.getTime()+n*864e5)}
  h[iso(y,0,1)]='Nouvel An';add(off(1),'Lundi de Pâques');h[iso(y,4,1)]='Fête du travail';h[iso(y,4,8)]='Victoire 1945';
  add(off(39),'Ascension');add(off(50),'Lundi de Pentecôte');h[iso(y,6,14)]='Fête nationale';h[iso(y,7,15)]='Assomption';
  h[iso(y,10,1)]='Toussaint';h[iso(y,10,11)]='Armistice';h[iso(y,11,25)]='Noël';return holCache[y]=h}

function eff(k){var e=S.days[k]||{},h=hols(S.year)[k];
  return {code:e.code!==undefined?e.code:(h?'F':''),com:e.com!==undefined?e.com:(h||''),e:e,hol:!!h}}
function num(v){return typeof v==='number'&&isFinite(v)?v:0}
function parseNum(v){var s=String(v).trim().replace(',','.');if(s==='')return null;var n=Number(s);return isFinite(n)&&n>=0?n:null}
function fmtN(n){return n.toLocaleString('fr-FR',{maximumFractionDigits:2})}
var eurF=new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'});
function eur(n){return eurF.format(n)}
function inp(n){return n===undefined||n===null||n===0?'':String(n).replace('.',',')}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}

function stats(m){var y=S.year,n=dim(y,m),f={},c={},i,d;
  FIELDS.forEach(function(x){f[x.k]=0});
  for(d=1;d<=n;d++){var r=eff(iso(y,m,d));if(r.code)c[r.code]=(c[r.code]||0)+1;
    FIELDS.forEach(function(x){f[x.k]+=num(r.e[x.k])})}
  return {f:f,c:c}}

function payKey(m){return S.year+'-'+m}
function pdata(m){return S.pay[payKey(m)]||{}}
function setP(m,k,v){var p=S.pay[payKey(m)]||(S.pay[payKey(m)]={});if(v===null)delete p[k];else p[k]=v}
function computePay(m){var st=stats(m),p=pdata(m),evs=0;
  var lines=LINES.map(function(L){var q=L.manual?num(p[L.k]):st.f[L.f],r=CFG.rates[L.k],a=q*r;evs+=a;return {k:L.k,l:L.l,q:q,r:r,a:a,manual:!!L.manual}});
  var prime=num(p.prime);evs+=prime;
  var base=p.base!==undefined?p.base:CFG.base,total=base+evs,pct=num(p.tax),tax=Math.round(total/100*pct*100)/100;
  return {lines:lines,prime:prime,evs:evs,base:base,total:total,pct:pct,tax:tax,net:total-tax}}

/* ---------- planning ---------- */
function renderLegend(){$('#legend').innerHTML=CODES.map(function(c){return '<span class="cd cat-'+CAT[c]+'"'+(TIPS[c]?' title="'+TIPS[c]+'"':'')+'>'+esc(c)+'</span>'}).join('')}
function renderPlanning(){
  var y=S.year,h='<thead><tr><th class="rh"></th>',m,d,today=todayIso();
  for(m=0;m<12;m++)h+='<th scope="col"><button type="button" data-gm="'+m+'">'+MON[m]+'</button></th>';
  h+='</tr></thead><tbody>';
  for(d=1;d<=31;d++){h+='<tr><th class="rh" scope="row">'+d+'</th>';
    for(m=0;m<12;m++){
      if(d>dim(y,m)){h+='<td class="pc void"></td>';continue}
      var k=iso(y,m,d),r=eff(k),w=dow(y,m,d),cls='pc'+(w===0||w===6?' we':'')+(k===today?' today':'');
      h+='<td class="'+cls+'" data-m="'+m+'" data-d="'+d+'"><span class="dw">'+DOWS[w].charAt(0)+'</span>'
        +(r.code?'<span class="cd cat-'+(CAT[r.code]||'work')+'">'+esc(r.code)+'</span>':'')
        +(w===1||d===1?'<i class="wn">S'+isoWeek(y,m,d)+'</i>':'')+'</td>'}
    h+='</tr>'}
  $('#plan').innerHTML=h+'</tbody>';
  /* décompte */
  var rows=CODES.map(function(c){return {l:c,get:function(s){return c==='C'?(s.c.C||0)+(s.c['1/2C']||0)/2:(c==='1/2C'?null:(s.c[c]||0))}}});
  rows=rows.filter(function(r){return r.l!=='1/2C'});
  rows.push({l:'Astr. taux A',get:function(s){return s.f.astA}},{l:'Astr. taux B',get:function(s){return s.f.astB}});
  var all=[];for(m=0;m<12;m++)all.push(stats(m));
  var t='<thead><tr><th></th>'+MON.map(function(x){return '<th>'+x+'</th>'}).join('')+'<th class="tot">Année</th></tr></thead><tbody>';
  rows.forEach(function(r){var sum=0;t+='<tr><th scope="row">'+esc(r.l)+(r.l==='C'?' <small style="color:var(--muted)">(½C inclus)</small>':'')+'</th>';
    all.forEach(function(s){var v=r.get(s);sum+=v;t+='<td'+(v?'':' class="z"')+'>'+(v?fmtN(v):'·')+'</td>'});
    t+='<td class="tot">'+(sum?fmtN(sum):'·')+'</td></tr>'});
  $('#stats').innerHTML=t+'</tbody>'}
function todayIso(){var n=new Date();return iso(n.getFullYear(),n.getMonth(),n.getDate())}

/* ---------- mois ---------- */
function optHtml(sel){return '<option value="">·</option>'+CODES.map(function(c){return '<option'+(c===sel?' selected':'')+'>'+esc(c)+'</option>'}).join('')}
function renderMonth(){
  var y=S.year,m=S.month,n=dim(y,m),d,today=todayIso();
  $('#m-title').textContent=MONTHS[m]+' '+y;
  $('#m-pills').innerHTML=MON.map(function(x,i){return '<button type="button" data-pm2="'+i+'" aria-pressed="'+(i===m)+'">'+x+'</button>'}).join('');
  var h='<thead><tr><th class="dcell" scope="col">Jour</th><th scope="col" style="width:5.2rem">Code</th><th scope="col" style="min-width:9rem">Commentaire</th>'
    +FIELDS.map(function(f){return '<th scope="col" style="width:3.5rem">'+f.l+'</th>'}).join('')+'</tr></thead><tbody>';
  for(d=1;d<=n;d++){var k=iso(y,m,d),r=eff(k),w=dow(y,m,d);
    h+='<tr class="dr'+(w===0||w===6?' we':'')+(r.hol?' hol':'')+(k===today?' today':'')+'" data-k="'+k+'" id="r-'+d+'">'
      +'<th class="dcell" scope="row"><b>'+pad(d)+'</b><span class="dn">'+DOWS[w]+'</span>'+(w===1||d===1?'<i class="wn">S'+isoWeek(y,m,d)+'</i>':'')
      +'<span class="more">Détails</span><span class="sum"></span></th>'
      +'<td class="cc" data-l="Code"><select data-f="code" aria-label="Code du '+d+'" class="'+(r.code?'cat-'+(CAT[r.code]||'work'):'')+'">'+optHtml(r.code)+'</select></td>'
      +'<td class="com" data-l="Commentaire"><input type="text" data-f="com" aria-label="Commentaire du '+d+'" value="'+esc(r.com)+'"></td>'
      +FIELDS.map(function(f){return '<td class="n" data-l="'+f.l+'"><input type="text" inputmode="decimal" data-f="'+f.k+'" aria-label="'+f.l+' le '+d+'" value="'+inp(r.e[f.k])+'"></td>'}).join('')
      +'</tr>'}
  h+='</tbody><tfoot><tr><th class="dcell" scope="row">Total</th><td></td><td></td>'+FIELDS.map(function(f){return '<td data-sum="'+f.k+'"></td>'}).join('')+'</tr></tfoot>';
  $('#mt').innerHTML=h;
  $$('#mt tr.dr').forEach(updRowSum);
  updMonth()}
function updRowSum(tr){var e=S.days[tr.dataset.k]||{},t=[];
  FIELDS.forEach(function(f){var v=num(e[f.k]);if(v)t.push(f.l+' '+fmtN(v))});
  $('.sum',tr).textContent=t.join(' · ')}
function updMonth(){var s=stats(S.month),p=computePay(S.month);
  $$('#mt [data-sum]').forEach(function(td){var v=s.f[td.dataset.sum];td.textContent=v?fmtN(v):''});
  $('#m-totals').innerHTML=FIELDS.map(function(f){var v=s.f[f.k];return v?'<span>'+f.l+' <b>'+fmtN(v)+'</b></span>':''}).join('')||'<span>Aucun total pour le moment</span>';
  $('#s-evs').textContent=eur(p.evs);$('#s-total').textContent=eur(p.total);$('#s-net').textContent=eur(p.net)}

/* ---------- paie ---------- */
function renderPaySum(){
  var t='<thead><tr><th>Mois</th><th>Base</th><th>Variable</th><th>Total</th><th>Impôt</th><th>Net</th><th>Versé en</th></tr></thead><tbody>',
    T={base:0,evs:0,total:0,tax:0,net:0};
  for(var m=0;m<12;m++){var p=computePay(m);T.base+=p.base;T.evs+=p.evs;T.total+=p.total;T.tax+=p.tax;T.net+=p.net;
    t+='<tr data-pm="'+m+'" class="'+(m===S.payMonth?'sel':'')+'" tabindex="0"><th scope="row">'+MONTHS[m]+'</th><td>'+eur(p.base)+'</td><td>'+eur(p.evs)+'</td><td>'+eur(p.total)+'</td><td>'+(p.tax?eur(p.tax):'·')+'</td><td class="net">'+eur(p.net)+'</td><td>'+(m<11?MON[m+1]:'Jan '+(S.year+1))+'</td></tr>'}
  $('#pay-sum').innerHTML=t+'</tbody><tfoot><tr><th>Année</th><td>'+eur(T.base)+'</td><td>'+eur(T.evs)+'</td><td>'+eur(T.total)+'</td><td>'+eur(T.tax)+'</td><td>'+eur(T.net)+'</td><td></td></tr></tfoot>'}
function renderPayDetail(){
  var m=S.payMonth,p=pdata(m),c=computePay(m);
  var h='<h2>'+MONTHS[m]+' '+S.year+'</h2><p class="lede" style="margin-bottom:.8rem">Versé en '+(m<11?MONTHS[m+1]:'janvier '+(S.year+1)).toLowerCase()+'.</p>'
   +'<table class="dl"><thead><tr><th>Ligne</th><th>Quantité</th><th>Tarif</th><th>Montant</th></tr></thead><tbody>'
   +'<tr class="sub"><th>Salaire de base</th><td></td><td></td><td><input class="w" type="text" inputmode="decimal" data-base placeholder="'+inp(CFG.base)+'" value="'+(p.base!==undefined?inp(p.base):'')+'" aria-label="Salaire de base du mois"></td></tr>';
  c.lines.forEach(function(L){
    h+='<tr><th>'+L.l+'</th><td>'+(L.manual?'<input type="text" inputmode="decimal" data-q="'+L.k+'" value="'+inp(L.q)+'" aria-label="Quantité '+L.l+'">':'<span class="auto" id="q-'+L.k+'">'+fmtN(L.q)+'</span>')+'</td>'
      +'<td>'+eur(L.r)+'</td><td id="a-'+L.k+'">'+eur(L.a)+'</td></tr>'});
  h+='<tr><th>Prime</th><td></td><td></td><td><input class="w" type="text" inputmode="decimal" data-prime value="'+inp(c.prime)+'" aria-label="Prime"></td></tr>'
   +'<tr class="sub"><th>Variable EVS</th><td></td><td></td><td id="d-evs">'+eur(c.evs)+'</td></tr>'
   +'<tr class="sub"><th>Total brut</th><td></td><td></td><td id="d-total">'+eur(c.total)+'</td></tr>'
   +'<tr><th>Impôt</th><td><input type="text" inputmode="decimal" data-tax value="'+inp(c.pct)+'" aria-label="Taux d\'impôt en pourcent"> %</td><td></td><td id="d-tax">'+eur(c.tax)+'</td></tr>'
   +'<tr class="big"><th>Net estimé</th><td></td><td></td><td id="d-net">'+eur(c.net)+'</td></tr></tbody></table>'
   +'<p class="hint">Les tarifs sont fixés par l\'administrateur. Les quantités en gris viennent de la saisie des jours.</p>';
  $('#pay-detail').innerHTML=h}
function updPay(){var c=computePay(S.payMonth);
  c.lines.forEach(function(L){var q=$('#q-'+L.k);if(q)q.textContent=fmtN(L.q);$('#a-'+L.k).textContent=eur(L.a)});
  $('#d-evs').textContent=eur(c.evs);$('#d-total').textContent=eur(c.total);$('#d-tax').textContent=eur(c.tax);$('#d-net').textContent=eur(c.net);
  renderPaySum()}

/* ---------- navigation ---------- */
var TABS=['planning','comptes','mois','paie','admin'];
function show(tab){if(TABS.indexOf(tab)<0||(tab==='admin'&&!ENV.admin))tab='planning';S.tab=tab;
  TABS.forEach(function(t){$('#v-'+t).hidden=t!==tab;$('#t-'+t).setAttribute('aria-selected',t===tab)});
  if(tab==='planning')renderPlanning();else if(tab==='mois')renderMonth();else if(tab==='paie'){renderPaySum();renderPayDetail()}else if(tab==='comptes')renderComptes();else renderAdmin()}
function renderAdmin(){
  var h='<thead><tr><th>Ligne</th><th>Tarif</th></tr></thead><tbody><tr class="sub"><th>Salaire de base par défaut</th><td><input class="w" type="text" inputmode="decimal" data-abase value="'+inp(CFG.base)+'" aria-label="Salaire de base par défaut"></td></tr>';
  LINES.forEach(function(L){h+='<tr><th>'+L.l+'</th><td><input type="text" inputmode="decimal" data-ar="'+L.k+'" value="'+inp(CFG.rates[L.k])+'" aria-label="Tarif '+L.l+'"></td></tr>'});
  $('#adm-rates').innerHTML=h+'</tbody>'}
function renderComptes(){
  $('#acc-name').textContent=ENV.me?ENV.me.email:'';
  $('#acc-role').textContent=ENV.admin?'Administrateur':'Utilisateur';
  $('#acc-admin').hidden=!ENV.admin;if(ENV.admin)loadUsers()}
function renderMembers(){
  var t=$('#adm-members');
  var h='<thead><tr><th class="l">Compte</th><th>Rôle</th><th>Dernière connexion</th><th></th></tr></thead><tbody>';
  USERS.forEach(function(u){var me=ENV.me&&u.email===ENV.me.email;
    h+='<tr><th class="l" scope="row"></th><td>'+(u.role==='admin'?'Admin':'Utilisateur')+'</td><td>'+fd(u.last_login)+'</td><td><div class="acts">'
      +'<button type="button" class="btn" data-act="pw" data-id="'+u.id+'">Mot de passe</button>'
      +(me?'':'<button type="button" class="btn" data-act="role" data-id="'+u.id+'">'+(u.role==='admin'?'Rendre utilisateur':'Rendre admin')+'</button>'
      +'<button type="button" class="btn warn" data-act="del" data-id="'+u.id+'">Supprimer</button>')+'</div></td></tr>'});
  t.innerHTML=h+'</tbody>';
  $$('tbody tr',t).forEach(function(tr,i){var th=$('th',tr),u=USERS[i];th.textContent=u.email;
    if(ENV.me&&u.email===ENV.me.email){var sp=document.createElement('span');sp.className='you';sp.textContent=' (vous)';th.appendChild(sp)}})}
function go(tab){if(location.hash!=='#'+tab)location.hash=tab;else show(tab)}
function renderAll(){$('#y-val').textContent=S.year;renderLegend();show(S.tab)}
window.addEventListener('hashchange',function(){var t=location.hash.slice(1);if(TABS.indexOf(t)>=0)show(t)});
$('#adm-rates').addEventListener('input',function(e){var t=e.target,n=parseNum(t.value);
  if(t.hasAttribute('data-abase'))CFG.base=n===null?DEF_BASE:n;
  else if(t.dataset.ar)CFG.rates[t.dataset.ar]=n===null?DEF_RATES[t.dataset.ar]:n;
  else return;saveCfg()});

/* ---------- événements ---------- */
$$('.tabs button').forEach(function(b){b.addEventListener('click',function(){go(b.dataset.tab)})});
$('#y-prev').addEventListener('click',function(){changeYear(-1)});
$('#y-next').addEventListener('click',function(){changeYear(1)});

$('#v-planning').addEventListener('click',function(e){
  var td=e.target.closest('td.pc[data-d]'),b=e.target.closest('[data-gm]');
  if(b){S.month=+b.dataset.gm;go('mois');return}
  if(td){S.month=+td.dataset.m;var d=td.dataset.d;go('mois');
    var r=$('#r-'+d);if(r){r.scrollIntoView({block:'center'});r.classList.add('flash');setTimeout(function(){r.classList.remove('flash')},1700)}}});

function goMonth(m){S.month=(m+12)%12;renderMonth()}
$('#m-prev').addEventListener('click',function(){goMonth(S.month-1)});
$('#m-next').addEventListener('click',function(){goMonth(S.month+1)});
$('#m-pills').addEventListener('click',function(e){var b=e.target.closest('[data-pm2]');if(b)goMonth(+b.dataset.pm2)});
function toPay(){S.payMonth=S.month;go('paie')}
$('#s-go').addEventListener('click',toPay);
$('#s-go').addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();toPay()}});

$('#mt').addEventListener('input',function(e){
  var t=e.target,f=t.dataset.f,tr=t.closest('tr.dr');if(!f||!tr)return;
  var k=tr.dataset.k,ent=S.days[k]||(S.days[k]={});
  if(f==='code'){ent.code=t.value;t.className=t.value?'cat-'+(CAT[t.value]||'work'):''}
  else if(f==='com'){ent.com=t.value}
  else{var n=parseNum(t.value);if(n===null)delete ent[f];else ent[f]=n;updRowSum(tr)}
  touch();updMonth()});
$('#mt').addEventListener('click',function(e){var th=e.target.closest('th.dcell');if(th&&th.parentNode.classList.contains('dr'))th.parentNode.classList.toggle('open')});

$('#v-paie').addEventListener('click',function(e){var tr=e.target.closest('tr[data-pm]');if(tr){S.payMonth=+tr.dataset.pm;renderPaySum();renderPayDetail()}});
$('#v-paie').addEventListener('keydown',function(e){if(e.key==='Enter'){var tr=e.target.closest('tr[data-pm]');if(tr){S.payMonth=+tr.dataset.pm;renderPaySum();renderPayDetail()}}});
$('#pay-detail').addEventListener('input',function(e){
  var t=e.target,m=S.payMonth,n=parseNum(t.value);
  if(t.hasAttribute('data-base'))setP(m,'base',n);
  else if(t.hasAttribute('data-prime'))setP(m,'prime',n);
  else if(t.hasAttribute('data-tax'))setP(m,'tax',n);
  else if(t.dataset.q)setP(m,t.dataset.q,n);
  else return;
  touch();updPay()});

/* sauvegarde */
function status(t){$('#bk-status').textContent=t}
function snapText(){return JSON.stringify({year:S.year,days:S.days,pay:S.pay})}
$('#backup').addEventListener('toggle',function(){if(this.open){$('#bk-text').value=snapText();status('')}});
$('#bk-copy').addEventListener('click',function(){var ta=$('#bk-text');ta.value=snapText();
  function fb(){ta.focus();ta.select();status('Texte sélectionné, copiez-le avec Ctrl+C.')}
  try{navigator.clipboard.writeText(ta.value).then(function(){status('Copié.')},fb)}catch(x){fb()}});
$('#bk-restore').addEventListener('click',function(){
  try{var o=JSON.parse($('#bk-text').value);if(!o||typeof o!=='object'||!o.days)throw 0;
    var y=String(S.year),n=0;
    Object.keys(o.days).forEach(function(k){if(k.slice(0,4)===y){S.days[k]=o.days[k];n++}});
    Object.keys(o.pay||{}).forEach(function(k){if(k.split('-')[0]===y)S.pay[k]=o.pay[k]});
    touch();renderCurrent();status(n+' jour(s) restauré(s) pour '+y+'.')}
  catch(x){status('Ce texte n\'est pas une sauvegarde valide.')}});
var clearT=null;
$('#bk-clear').addEventListener('click',function(){var b=this;
  if(!clearT){b.textContent='Confirmer l\'effacement';status('Toutes les saisies de '+S.year+' seront perdues.');clearT=setTimeout(function(){clearT=null;b.textContent='Effacer l\'année';status('')},4000);return}
  clearTimeout(clearT);clearT=null;b.textContent='Effacer l\'année';S.days={};S.pay={};touch();renderCurrent();$('#bk-text').value=snapText();status('Année '+S.year+' effacée.')});

/* connexion, déconnexion et formulaires de comptes */
$('#login-form').addEventListener('submit',function(e){e.preventDefault();
  var email=$('#lg-email').value.trim(),pw=$('#lg-pass').value;
  if(!email||!pw){loginMsg('Saisissez votre e-mail et votre mot de passe.',true);return}
  loginMsg('Connexion…');$('#lg-submit').disabled=true;
  api('POST',signupMode?'/api/signup':'/api/login',{email:email,password:pw}).then(function(){$('#lg-pass').value='';loginMsg('');return bootApp()},
    function(er){loginMsg(er.message,true)}).then(function(){$('#lg-submit').disabled=false})});
$('#lg-toggle').addEventListener('click',function(){setSignup(!signupMode)});
$('#logout').addEventListener('click',function(){flush().then(function(){return api('POST','/api/logout',{})}).then(function(){showLogin('')},function(){showLogin('')})});
function msg(id,t,err){var m=$(id);m.textContent=t||'';m.classList.toggle('err',!!err)}
$('#pw-form').addEventListener('submit',function(e){e.preventDefault();
  var o=$('#pw-old').value,n=$('#pw-new').value,n2=$('#pw-new2').value;
  if(n!==n2){msg('#pw-msg','Les deux nouveaux mots de passe sont différents.',true);return}
  if(n.length<10){msg('#pw-msg','Le nouveau mot de passe doit contenir au moins 10 caractères.',true);return}
  api('POST','/api/password',{old:o,next:n}).then(function(){$('#pw-old').value=$('#pw-new').value=$('#pw-new2').value='';msg('#pw-msg','Mot de passe modifié.')},
    function(er){msg('#pw-msg',er.message,true)})});
$('#add-form').addEventListener('submit',function(e){e.preventDefault();
  api('POST','/api/users',{email:$('#add-email').value,password:$('#add-pw').value,role:$('#add-role').value}).then(function(){
    $('#add-email').value=$('#add-pw').value='';msg('#add-msg','Compte ajouté.');loadUsers()},function(er){msg('#add-msg',er.message,true)})});
var delT=null;
$('#adm-members').addEventListener('click',function(e){
  var b=e.target.closest('button[data-act]');if(!b)return;var id=+b.dataset.id,u=USERS.filter(function(x){return x.id===id})[0];if(!u)return;
  var m=$('#adm-msg');m.textContent='';
  if(b.dataset.act==='pw'){resetTarget=id;$('#reset-label').firstChild.textContent='Nouveau mot de passe pour '+u.email+' (10 caractères minimum)';$('#reset-pw').value='';$('#reset-form').hidden=false;$('#reset-pw').focus()}
  else if(b.dataset.act==='role'){api('PATCH','/api/users/'+id,{role:u.role==='admin'?'user':'admin'}).then(loadUsers,function(er){m.textContent=er.message})}
  else if(b.dataset.act==='del'){
    if(b.dataset.armed!=='1'){b.dataset.armed='1';b.textContent='Confirmer';m.textContent='Le compte de '+u.email+' et toutes ses données seront supprimés.';
      clearTimeout(delT);delT=setTimeout(function(){b.dataset.armed='';b.textContent='Supprimer';m.textContent=''},4000);return}
    clearTimeout(delT);api('DELETE','/api/users/'+id).then(function(){m.textContent='Compte supprimé.';loadUsers()},function(er){m.textContent=er.message})}});
$('#reset-form').addEventListener('submit',function(e){e.preventDefault();var m=$('#adm-msg');
  api('PATCH','/api/users/'+resetTarget,{password:$('#reset-pw').value}).then(function(){$('#reset-form').hidden=true;$('#reset-pw').value='';m.textContent='Mot de passe modifié. La personne devra se reconnecter.'},function(er){m.textContent=er.message})});
$('#reset-cancel').addEventListener('click',function(){$('#reset-form').hidden=true;$('#reset-pw').value=''});

/* démarrage */
var wantTab=location.hash.slice(1);
var nowD=new Date();if(nowD.getFullYear()===S.year){S.month=nowD.getMonth();S.payMonth=nowD.getMonth()}
$('#y-val').textContent=S.year;renderLegend();
if(TABS.indexOf(wantTab)>=0)S.tab=wantTab;
api('GET','/api/info').then(function(i){ENV.signup=!!i.signup},function(){}).then(bootApp);
})();
