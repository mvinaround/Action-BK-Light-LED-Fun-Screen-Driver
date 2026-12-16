import test from 'node:test';
import assert from 'node:assert/strict';
test('clock, Nixie, rotating feeds, failure and stop',async t=>{
  const els={}, el=id=>els[id]??={value:''};
  let lines=[],now=0,poll;
  const ctx={canvas:{},fillRect(){lines=[]},measureText(){return {width:40}},
    fillText(v){lines.push(v)},getImageData(){return {data:lines}},save(){},restore(){},beginPath(){},roundRect(){},fill(){}};
  globalThis.document={getElementById:el,querySelector:el,createElement:()=>({getContext:()=>ctx})};
  globalThis.window={signPicker:{fuel:async()=>({ok:true,old:true,station:{name:'Shop'},price:133,fuel:'E10'})}};
  t.mock.method(Date,'now',()=>now);
  t.mock.method(globalThis,'setInterval',fn=>{poll=fn;return 1});
  t.mock.method(globalThis,'clearInterval',()=>{poll=null});
  t.mock.method(globalThis,'fetch',async url=>({ok:true,json:async()=>url.includes('geocoding')?
    {results:[{name:'Town',country_code:'GB'}]}:url.includes('forecast')?
    {current:{temperature_2m:11.6,weather_code:0}}:{stats:{count:0}}}));
  el('face').value='rotate';el('seconds').value='5';el('town').value='Town';
  el('fuel-url').value='sample';el('json-url').value='https://example.org';el('json-key').value='stats.count';
  const {dashboard}=await import('./dashboard.js');
  const board=dashboard(()=>{});
  el('switch-mode').onclick();
  await new Promise(setImmediate);
  assert.match(board.frame()[0],/^\d\d:\d\d:\d\d$/);
  now=5000;assert.equal(board.frame().length,8);
  now=10000;assert.deepEqual(board.frame(),['Town GB','12°C Clear']);
  now=15000;assert.deepEqual(board.frame(),['OLD Shop','E10 133.0p']);
  now=20000;assert.deepEqual(board.frame(),['Data','0']);
  now=70000;fetch.mock.mockImplementation(async()=>{throw Error('offline')});
  poll();await new Promise(setImmediate);
  assert.deepEqual(board.frame(),['DATA','NO DATA']);
  el('switch-mode').onclick();assert.equal(poll,null);
});
