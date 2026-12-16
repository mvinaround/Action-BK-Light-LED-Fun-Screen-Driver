const $ = id => document.getElementById(id);
const ctx = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
ctx.canvas.width = 64;
ctx.canvas.height = 16;
const fields = ['face','town','fuel-url','json-url','json-key','json-label','seconds','ink'];
const key = 'dashboard-v1';
let settings, active = false, started, generation = 0, timer, stamp, pixels;
const values = {};
const periods = {weather:900, fuel:300, data:60};
const read = () => Object.fromEntries(fields.map(id => [id,$(id).value.trim()]));
function pages() {
  if (settings.face !== 'rotate') return [settings.face];
  return ['clock','nixie',...Object.keys(periods).filter(id => settings[{weather:'town',fuel:'fuel-url',data:'json-url'}[id]])];
}
async function json(url) {
  const res = await fetch(url,{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(9000)});
  if (!res.ok) throw Error('HTTP ' + res.status);
  return res.json();
}
async function get(id,s) {
  if (id === 'weather') {
    if (!s.town) throw Error('Enter a town');
    const place = (await json('https://geocoding-api.open-meteo.com/v1/search?count=1&name='+encodeURIComponent(s.town))).results?.[0];
    if (!place) throw Error('Town not found');
    const {current:c} = await json('https://api.open-meteo.com/v1/forecast?latitude='+place.latitude+'&longitude='+place.longitude+'&current=temperature_2m,weather_code');
    const n = c.weather_code;
    const sky = n===0?'Clear':n<=3?'Cloud':n<=48?'Fog':n>=95?'Storm':(n>=71&&n<=77)||n>=85?'Snow':'Rain';
    return [place.name+' '+place.country_code,Math.round(c.temperature_2m)+'°C '+sky];
  }
  if (id === 'fuel') {
    if (!s['fuel-url']) throw Error('Paste a generated feed URL');
    const d = await window.signPicker.fuel(s['fuel-url']);
    if (!d.ok) throw Error(d.error);
    return [(d.old?'OLD ':'')+d.station.name,d.fuel.replace('_STANDARD','').replace('_PREMIUM','+')+' '+d.price.toFixed(1)+'p'];
  }
  if (!s['json-url'].startsWith('https://')) throw Error('Enter an HTTPS JSON URL');
  let v = await json(s['json-url']);
  for (const part of s['json-key'].split('.').filter(Boolean)) v = v!=null && Object.hasOwn(v,part) ? v[part] : undefined;
  if (!['string','number','boolean'].includes(typeof v)) throw Error('Check the JSON field path');
  return [s['json-label']||'Data',String(v).slice(0,100)];
}
function report() {
  $('feed-state').textContent = pages().filter(id=>periods[id]).map(id=>id+' · '+values[id].note).join('\n');
}
function restart() {
  const token = ++generation;
  clearInterval(timer);
  started = Date.now();
  stamp = null;
  if (!active) return;
  for (const id of Object.keys(periods)) values[id]={note:'Loading…',next:0};
  function poll(){
    for (const id of pages().filter(id=>periods[id])) {
      const row = values[id];
      if (Date.now()<row.next) continue;
      row.next=Infinity;
      get(id,settings).then(lines=>{
        row.lines=lines;
        row.note=lines.join(' · ')+' · '+new Date().toLocaleTimeString();
      }).catch(e=>{
        row.lines=[id.toUpperCase(),'NO DATA'];
        row.note=e.message+' · retry in 60s';
        row.error=true;
      }).finally(()=>{
        if(token!==generation)return;
        row.next=Date.now()+(row.error?60:periods[id])*1000;
        row.error=false;
        stamp=null;
        report();
      });
    }
    report();
  }
  poll();
  timer=setInterval(poll,10000);
}
function line(str,y,size,color) {
  ctx.font='bold '+size+'px monospace';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillStyle=color;
  const width=Math.ceil(ctx.measureText(str).width);
  if(width<=72) ctx.fillText(str,32,y,64);
  else {
    const x=width/2-(Math.floor((Date.now()-started)/250)*2)%(width+10);
    ctx.fillText(str,x,y);
    ctx.fillText(str,x+width+10,y);
  }
}
function frame() {
  const now=Date.now(), tick=Math.floor(now/250);
  if(stamp===tick)return pixels;
  stamp=tick;
  const list=pages();
  const id=list[Math.floor((now-started)/(1000*Number(settings.seconds)))%list.length];
  const time=new Date(now).toTimeString().slice(0,8);
  ctx.fillStyle='#000';
  ctx.fillRect(0,0,64,16);
  if(id==='clock') line(time,8,13,settings.ink);
  else if(id==='nixie'){
    ctx.save();
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 13px monospace';
    let x=0;
    for(const ch of time){
      const w=ch===':'?5:9;
      if(w===9){
        ctx.fillStyle='#401301';
        ctx.beginPath();ctx.roundRect(x,0,8,16,4);ctx.fill();
      }
      ctx.shadowColor='#ff4700';ctx.shadowBlur=3;ctx.fillStyle='#ffb346';
      ctx.fillText(ch,x+w/2,8,8);
      ctx.shadowBlur=0;x+=w;
    }
    ctx.restore();
  } else {
    const [a,b]=values[id].lines||[id.toUpperCase(),'Loading'];
    line(a,4,8,a.startsWith('OLD ')?'#ff7a30':settings.ink);
    line(b,12,8,'white');
  }
  pixels=ctx.getImageData(0,0,64,16).data;
  return pixels;
}
export function dashboard(update) {
  try {
    const saved=JSON.parse(localStorage.getItem(key));
    for(const id of fields) if(saved?.[id]!=null) $(id).value=saved[id];
  } catch {}
  settings=read();
  $('apply-feed').onclick=()=>{
    settings=read();
    try {localStorage.setItem(key,JSON.stringify({...settings,'json-url':''}));} catch {}
    restart();
  };
  $('face').onchange=()=>$('apply-feed').click();
  $('open-maker').onclick=()=>window.signPicker.openMaker();
  $('switch-mode').onclick=()=>{
    active=!active;
    $('dashboard').hidden=!active;
    $('compose-panel').hidden=active;
    document.querySelector('.output-settings').hidden=active;
    document.querySelector('h1').textContent=active?'Live dashboard':'Composition studio';
    $('switch-mode').textContent=active?'Composition studio':'Live dashboard';
    $('upload-progress').hidden=true;
    $('transfer-data').hidden=true;
    restart();update();
  };
  return {get active(){return active},frame};
}
