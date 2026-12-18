// India FM dial: dial, tuning, audio and station lists
(()=>{
const CITIES=window.CITIES;
const API=['https://de1.api.radio-browser.info','https://fi1.api.radio-browser.info','https://de2.api.radio-browser.info'];
const PX=12, MIN=88, MAX=108;
// On an https page the browser blocks http:// audio (mixed content), so only https streams are usable there.
const SECURE=location.protocol==='https:';
const playable=x=>x.url_resolved&&(!SECURE||x.url_resolved.startsWith('https:'));
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const audio=$('audio'), dial=$('dial'), scale=$('scale');
let city=localStore('city')||'Delhi', freq=+localStore('freq')||98.3, on=false, current=null, cands=[], ci=0, tuneTimer=null, ctx=null, noiseGain=null;
const cache={};

function localStore(k,v){try{if(v===undefined)return localStorage.getItem('fm_'+k);localStorage.setItem('fm_'+k,v)}catch(e){return null}}

async function api(path){
  for(const h of API){
    try{const r=await fetch(h+path);if(r.ok)return await r.json()}catch(e){}
  }
  throw new Error('directory unreachable');
}

/* ---------- dial ---------- */
function buildScale(){
  let h='';
  for(let i=0;i<=(MAX-MIN)*10;i++){
    const f=MIN+i/10, x=i*PX, whole=i%10===0, half=i%5===0;
    h+=`<div class="tick ${whole?'w':half?'h':''}" style="left:${x}px"></div>`;
    if(whole)h+=`<div class="lab" style="left:${x}px">${f}</div>`;
  }
  CITIES[city].forEach(([f,n])=>{h+=`<div class="mk" style="left:${Math.round((f-MIN)*10)*PX}px">${esc(n)}</div>`});
  scale.innerHTML=h;
  scale.style.width=((MAX-MIN)*10*PX)+'px';
}
function placeScale(){
  scale.style.transform=`translateX(${dial.clientWidth/2-(freq-MIN)*10*PX}px)`;
}
new ResizeObserver(placeScale).observe(dial);

function stationAt(f){return CITIES[city].find(s=>Math.abs(s[0]-f)<0.05)}
function nearestDist(f){return Math.min(...CITIES[city].map(s=>Math.abs(s[0]-f)))}

function setFreq(f,immediate){
  f=Math.round(Math.min(MAX,Math.max(MIN,f))*10)/10;
  if(f===freq&&!immediate)return;
  freq=f;localStore('freq',f);
  $('fq').textContent=f.toFixed(1);
  dial.setAttribute('aria-valuenow',f);
  placeScale();
  const d=nearestDist(f);
  $('sig').style.width=Math.max(0,100-d*250)+'%';
  renderList();
  const s=stationAt(f);
  if(!s){
    clearTimeout(tuneTimer);stopStream();current=null;
    showStation(d<0.35?'Weak signal…':'No station',null);
    status(on?'Static':'Off',on?'':'');
    noise(on?Math.min(.18,.05+d*.25):0);
    return;
  }
  if(current&&current.key===city+s[0])return;
  showStation(s[1],null);
  noise(on?.05:0);
  clearTimeout(tuneTimer);
  tuneTimer=setTimeout(()=>{if(on)playFM(s)},immediate?0:350);
}

/* drag / wheel / keys */
let sx=0,sf=0,dragging=false;
dial.addEventListener('pointerdown',e=>{dragging=true;sx=e.clientX;sf=freq;dial.setPointerCapture(e.pointerId);dial.classList.add('drag')});
dial.addEventListener('pointermove',e=>{if(dragging)setFreq(sf-(e.clientX-sx)/(10*PX))});
const end=()=>{dragging=false;dial.classList.remove('drag')};
dial.addEventListener('pointerup',end);dial.addEventListener('pointercancel',end);
dial.addEventListener('wheel',e=>{e.preventDefault();setFreq(freq+(e.deltaY+e.deltaX>0?.1:-.1))},{passive:false});
dial.addEventListener('keydown',e=>{
  const st=e.shiftKey?1:.1;
  if(e.key==='ArrowRight'||e.key==='ArrowUp'){e.preventDefault();setFreq(freq+st)}
  if(e.key==='ArrowLeft'||e.key==='ArrowDown'){e.preventDefault();setFreq(freq-st)}
});
function seek(dir){
  const list=CITIES[city].map(s=>s[0]).sort((a,b)=>a-b);
  let t=dir>0?list.find(f=>f>freq+.01):[...list].reverse().find(f=>f<freq-.01);
  if(t===undefined)t=dir>0?list[0]:list[list.length-1];
  setFreq(t,true);
}
$('seekL').onclick=()=>seek(-1);$('seekR').onclick=()=>seek(1);
$('stepL').onclick=()=>setFreq(freq-.1);$('stepR').onclick=()=>setFreq(freq+.1);

/* ---------- audio ---------- */
function initAudio(){
  if(ctx)return;
  try{
    ctx=new (window.AudioContext||window.webkitAudioContext)();
    const len=ctx.sampleRate*2, buf=ctx.createBuffer(1,len,ctx.sampleRate), d=buf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
    const src=ctx.createBufferSource();src.buffer=buf;src.loop=true;
    const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=2500;bp.Q.value=.6;
    noiseGain=ctx.createGain();noiseGain.gain.value=0;
    src.connect(bp).connect(noiseGain).connect(ctx.destination);src.start();
  }catch(e){ctx=null}
}
function noise(v){if(noiseGain)noiseGain.gain.setTargetAtTime(v*+$('vol').value,ctx.currentTime,.08)}
$('vol').oninput=e=>{audio.volume=+e.target.value;localStore('vol',e.target.value)};
audio.volume=+(localStore('vol')||.8);$('vol').value=audio.volume;

$('power').onclick=()=>{
  on=!on;
  $('power').textContent=on?'⏻ Power off':'⏻ Power on';
  if(on){initAudio();ctx&&ctx.resume();current=null;setFreq(freq,true);if(!stationAt(freq))status('Static','')}
  else{stopStream();noise(0);current=null;status('Off','')}
};

function status(t,cls){$('st').textContent=t;$('dot').className='dot '+(cls||'')}
function showStation(name,logo){
  $('sn').textContent=name;
  const l=$('logo');
  if(logo){l.src=logo;l.hidden=false;l.onerror=()=>l.hidden=true}else l.hidden=true;
}
function stopStream(){audio.pause();audio.removeAttribute('src');audio.load()}

async function findStreams(s){
  const key=city+'|'+s[2];
  if(cache[key])return cache[key];
  const r=await api(`/json/stations/search?name=${encodeURIComponent(s[2])}&countrycode=IN&hidebroken=true&order=votes&reverse=true&limit=${SECURE?200:60}`);
  const c=city.toLowerCase(), alt={bengaluru:'bangalore',chennai:'madras',kolkata:'calcutta',mumbai:'bombay'}[c];
  const score=x=>{
    const t=(x.name+' '+x.state+' '+x.tags).toLowerCase();
    return (t.includes(c)||(alt&&t.includes(alt))?5:0)+(x.lastcheckok?2:0)+(x.url_resolved.startsWith('https')?.5:0)+Math.min(3,x.votes/500);
  };
  const out=r.filter(playable).sort((a,b)=>score(b)-score(a));
  out.httpOnly=!out.length&&r.some(x=>x.url_resolved);
  cache[key]=out;return out;
}

async function playFM(s){
  const key=city+s[0];
  current={key,s};
  stopStream(); // don't let the previous station keep playing if this one has no playable stream
  status('Tuning…','busy');
  try{cands=await findStreams(s)}catch(e){cands=[]}
  if(current?.key!==key)return;
  ci=0;
  if(!cands.length){status(cands.httpOnly?'This station only streams over http, which this secure site can’t play':'No online stream found for this station','');noise(.12);return}
  tryCand(key);
}
function tryCand(key){
  if(current?.key!==key)return;
  if(ci>=cands.length){status('Every stream for this station failed','');noise(.12);return}
  const c=cands[ci];
  showStation(current.s?current.s[1]:c.name,c.favicon);
  status('Connecting…','busy');
  audio.src=c.url_resolved;
  audio.play().catch(()=>{});
  audio.dataset.key=key;
}
audio.addEventListener('playing',()=>{status('Live'+(cands[ci]?.bitrate?` · ${cands[ci].bitrate} kbps`:''),'live');noise(0);if(cands[ci])fetch(API[0]+'/json/url/'+cands[ci].stationuuid).catch(()=>{})});
audio.addEventListener('error',()=>{if(!audio.getAttribute('src'))return;ci++;tryCand(audio.dataset.key)});
audio.addEventListener('waiting',()=>{if(on&&current)status('Buffering…','busy')});

/* play from directory (no frequency) */
function playOnline(x){
  if(!on){on=true;$('power').textContent='⏻ Power off';initAudio();ctx&&ctx.resume()}
  clearTimeout(tuneTimer);
  const key='online'+x.stationuuid;
  current={key,s:null};cands=[x];ci=0;
  $('fq').textContent='ONLINE';
  noise(0);renderList();
  tryCand(key);
}

/* ---------- lists ---------- */
function renderList(){
  $('cityTitle').textContent=`Stations on the dial · ${city}`;
  $('stations').innerHTML=CITIES[city].map(([f,n],i)=>`<button class="row ${Math.abs(f-freq)<.05?'on':''}" data-i="${i}"><b>${f.toFixed(1)}</b><span class="t">${esc(n)}</span></button>`).join('');
}
$('stations').onclick=e=>{
  const b=e.target.closest('.row');if(!b)return;
  if(!on)$('power').click();
  setFreq(CITIES[city][+b.dataset.i][0],true);
};

let browseData=[];
async function loadBrowse(q){
  $('browse').innerHTML='<p class="sub">Loading…</p>';
  try{
    const path=q?`/json/stations/search?name=${encodeURIComponent(q)}&countrycode=IN&hidebroken=true&order=votes&reverse=true&limit=${SECURE?200:60}`
               :`/json/stations/search?countrycode=IN&hidebroken=true&order=votes&reverse=true&limit=${SECURE?200:60}`;
    browseData=(await api(path)).filter(playable).slice(0,60);
    $('browse').innerHTML=browseData.length?browseData.map((x,i)=>`<button class="row" data-i="${i}">${x.favicon?`<img src="${esc(x.favicon)}" alt="" onerror="this.style.visibility='hidden'">`:'<img alt="" style="visibility:hidden">'}<span class="t">${esc(x.name.trim())}<small>${esc([x.state,x.language,x.tags.split(',').slice(0,2).join(', ')].filter(Boolean).join(' · '))}</small></span></button>`).join('')
      :'<p class="sub">No stations matched.</p>';
  }catch(e){$('browse').innerHTML='<p class="sub">Couldn’t reach the station directory. Check your connection and reload.</p>'}
}
$('browse').onclick=e=>{const b=e.target.closest('.row');if(b)playOnline(browseData[+b.dataset.i])};
$('sform').onsubmit=e=>{e.preventDefault();loadBrowse($('q').value.trim())};
addEventListener('claude:export',e=>e.detail?.setRows?.('#browse',browseData.map(x=>({Name:x.name,State:x.state,Language:x.language,Stream:x.url_resolved}))));

/* city */
$('city').innerHTML=Object.keys(CITIES).map(c=>`<option ${c===city?'selected':''}>${c}</option>`).join('');
$('city').onchange=e=>{city=e.target.value;localStore('city',city);current=null;buildScale();setFreq(freq,true)};
if(!CITIES[city])city='Delhi';

buildScale();
$('fq').textContent=freq.toFixed(1);
setFreq(freq,true);
loadBrowse('');
})();
