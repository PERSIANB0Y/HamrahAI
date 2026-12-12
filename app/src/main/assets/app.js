(()=>{'use strict';
const $=id=>document.getElementById(id);
const PAGE_COUNT=4, LAST_PAGE=PAGE_COUNT-1;
const pageNames=['chat','models','activity','settings'];
let active=0, progress=0, pageGesture=null, dockGesture=null, paintFrame=0, toastTimer, suppressTabClick=false, suppressPageClick=false;
const pagesEl=$('pages'),viewport=$('viewport'),dock=$('tabDock'),indicator=$('tabIndicator');
// Suppress the browser's native right-click / long-press context menu inside the app.
document.querySelector('.app').addEventListener('contextmenu',e=>e.preventDefault());

const tabs=[...document.querySelectorAll('.tab')];
dock.classList.add('is-collapsed');
dock.setAttribute('aria-expanded','false');
dock.addEventListener('click',e=>{
  if(dock.classList.contains('is-collapsed')){
    dock.classList.remove('is-collapsed');
    dock.setAttribute('aria-expanded','true');
  }else if(e.target===dock){
    dock.classList.add('is-collapsed');
    dock.setAttribute('aria-expanded','false');
  }
});
const pageEls=[...document.querySelectorAll('.page')];
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const reducedMotion=()=>document.body.classList.contains('reduce-motion')||window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function showToast(message){const el=$('toast');el.textContent=message;el.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.style.display='none'},2200)}
function renderProgress(value,dragging=false){
  progress=clamp(value,0,LAST_PAGE);
  pagesEl.classList.toggle('is-dragging',dragging);
  indicator.classList.toggle('is-dragging',dragging);
  dock.classList.toggle('is-scrubbing',dragging);
  pagesEl.style.transform=`translate3d(${-progress*25}%,0,0)`;
  indicator.style.transform=`translate3d(${progress*100}%,0,0)`;
  pageEls.forEach((page,i)=>{
    const focus=clamp(1-Math.abs(progress-i),0,1);
    page.style.setProperty('--page-focus',focus.toFixed(3));
    page.style.opacity=(.84+focus*.16).toFixed(3);
    page.style.transform=`scale(${(.986+focus*.014).toFixed(3)})`;
  });
  tabs.forEach((tab,i)=>{
    const focus=clamp(1-Math.abs(progress-i),0,1);
    tab.style.setProperty('--tab-focus',focus.toFixed(3));
    const light=document.body.classList.contains('light');
    const activeColor=light?[24,93,168]:[255,255,255];
    const inactiveColor=light?[113,131,154]:[158,179,206];
    const rgb=inactiveColor.map((v,k)=>Math.round(v+(activeColor[k]-v)*focus));
    tab.style.color=`rgb(${rgb.join(',')})`;
    const selected=Math.round(progress)===i;
    tab.classList.toggle('active',selected);
    if(selected)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');
  });
}
function setPage(index,animate=true){
  active=clamp(index,0,LAST_PAGE);
  if(reducedMotion())animate=false;
  renderProgress(active,!animate);
  if(!animate){
    requestAnimationFrame(()=>{pagesEl.classList.remove('is-dragging');indicator.classList.remove('is-dragging');dock.classList.remove('is-scrubbing')});
  }
}
function nearestPage(value){return clamp(Math.round(value),0,LAST_PAGE)}
function queuePaint(value){
  progress=clamp(value,0,LAST_PAGE);
  if(paintFrame)return;
  paintFrame=requestAnimationFrame(()=>{paintFrame=0;renderProgress(progress,true)});
}
function dockIndexAt(clientX,rect){
  const innerLeft=rect.left+5, innerWidth=Math.max(1,rect.width-10);
  return clamp(((clientX-innerLeft)/innerWidth)*PAGE_COUNT-.5,0,LAST_PAGE);
}

// A normal tap selects a tab. Pointer scrubbing is handled by the dock itself.
tabs.forEach((tab,i)=>tab.addEventListener('click',()=>{
  if(suppressTabClick)return;
  setPage(i);
}));

// Swipe the page canvas. The track stays directly attached to the finger.
viewport.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch')return;
  // Allow horizontal swipes to begin anywhere, including on tappable cards.
  // Text entry and links retain their normal browser interactions.
  if((e.pointerType==='mouse'&&e.button!==0)||e.target.closest('textarea,input,select,[contenteditable="true"],a'))return;
  pageGesture={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,startPage:active,dragging:false};
});
viewport.addEventListener('pointermove',e=>{
  const g=pageGesture;if(!g||g.id!==e.pointerId)return;
  const dx=e.clientX-g.x,dy=e.clientY-g.y;g.lastX=e.clientX;
  if(!g.dragging&&Math.abs(dx)>7&&Math.abs(dx)>Math.abs(dy)*1.12){
    g.dragging=true;viewport.classList.add('page-swiping');
    try{viewport.setPointerCapture(e.pointerId)}catch(_){}
  }
  if(g.dragging){e.preventDefault();queuePaint(g.startPage-dx/Math.max(1,viewport.clientWidth))}
},{passive:false});
function finishPageGesture(e){
  const g=pageGesture;if(!g||g.id!==e.pointerId)return;pageGesture=null;
  viewport.classList.remove('page-swiping');
  if(!g.dragging)return;
  const target=nearestPage(g.startPage-(g.lastX-g.x)/Math.max(1,viewport.clientWidth));
  if(paintFrame){cancelAnimationFrame(paintFrame);paintFrame=0}
  setPage(target);
  // Prevent a swipe that started on a button from activating it on release.
  suppressPageClick=true;setTimeout(()=>{suppressPageClick=false},120);
}
viewport.addEventListener('pointerup',finishPageGesture);
viewport.addEventListener('pointercancel',finishPageGesture);
viewport.addEventListener('lostpointercapture',finishPageGesture);
viewport.addEventListener('click',e=>{
  if(!suppressPageClick)return;
  e.preventDefault();e.stopPropagation();suppressPageClick=false;
},true);

// Glass dock: the pill and page track scrub 1:1 with the finger. Release snaps
// to the nearest of four stops, with the same interruptible spring-like settle.
dock.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'||(e.pointerType==='mouse'&&e.button!==0))return;
  if(e.target.closest('button'))e.preventDefault();
  const rect=dock.getBoundingClientRect();
  dockGesture={id:e.pointerId,startX:e.clientX,lastX:e.clientX,rect,dragging:false};
  try{dock.setPointerCapture(e.pointerId)}catch(_){}
});
dock.addEventListener('pointermove',e=>{
  const g=dockGesture;if(!g||g.id!==e.pointerId)return;
  g.lastX=e.clientX;
  if(!g.dragging&&Math.abs(e.clientX-g.startX)>5){
    g.dragging=true;suppressTabClick=true;dock.classList.add('dragging');
  }
  if(g.dragging){e.preventDefault();queuePaint(dockIndexAt(e.clientX,g.rect))}
},{passive:false});
function finishDockGesture(e){
  const g=dockGesture;if(!g||g.id!==e.pointerId)return;dockGesture=null;
  if(paintFrame){cancelAnimationFrame(paintFrame);paintFrame=0}
  if(g.dragging){
    setPage(nearestPage(dockIndexAt(g.lastX,g.rect)));
    suppressTabClick=true;setTimeout(()=>{suppressTabClick=false},100);
  }else{
    const target=nearestPage(dockIndexAt(e.clientX,g.rect));
    setPage(target);
    suppressTabClick=true;setTimeout(()=>{suppressTabClick=false},100);
  }
  dock.classList.remove('dragging');
}
dock.addEventListener('pointerup',finishDockGesture);
dock.addEventListener('pointercancel',finishDockGesture);
dock.addEventListener('lostpointercapture',finishDockGesture);


// Android WebView touch path: horizontal gestures are handled here; vertical scrolling stays native.
let touchPage=null,touchDock=null;
const findTouch=(list,id)=>Array.from(list).find(t=>t.identifier===id);
function touchStartPage(e){
  if(e.touches.length!==1)return;
  const t=e.changedTouches[0];
  if(e.target.closest('textarea,input,select,[contenteditable="true"],a'))return;
  touchPage={id:t.identifier,x:t.clientX,y:t.clientY,lastX:t.clientX,startPage:active,dragging:false};
}
function touchMovePage(e){
  const g=touchPage;if(!g)return;
  const t=findTouch(e.touches,g.id);if(!t)return;
  const dx=t.clientX-g.x,dy=t.clientY-g.y;g.lastX=t.clientX;
  if(!g.dragging&&Math.abs(dx)>8&&Math.abs(dx)>Math.abs(dy)*1.08){g.dragging=true;viewport.classList.add('page-swiping')}
  if(g.dragging){if(e.cancelable)e.preventDefault();queuePaint(g.startPage-dx/Math.max(1,viewport.clientWidth))}
}
function touchEndPage(e){
  const g=touchPage;if(!g)return;
  const t=findTouch(e.changedTouches,g.id);if(t)g.lastX=t.clientX;
  touchPage=null;viewport.classList.remove('page-swiping');if(!g.dragging)return;
  if(paintFrame){cancelAnimationFrame(paintFrame);paintFrame=0}
  setPage(nearestPage(g.startPage-(g.lastX-g.x)/Math.max(1,viewport.clientWidth)));
  suppressPageClick=true;setTimeout(()=>suppressPageClick=false,180);
}
viewport.addEventListener('touchstart',touchStartPage,{passive:true});
viewport.addEventListener('touchmove',touchMovePage,{passive:false});
viewport.addEventListener('touchend',touchEndPage,{passive:true});
viewport.addEventListener('touchcancel',touchEndPage,{passive:true});
function touchStartDock(e){
  if(e.touches.length!==1)return;
  const t=e.changedTouches[0];
  touchDock={id:t.identifier,startX:t.clientX,lastX:t.clientX,rect:dock.getBoundingClientRect(),dragging:false};
}
function touchMoveDock(e){
  const g=touchDock;if(!g)return;
  const t=findTouch(e.touches,g.id);if(!t)return;
  g.lastX=t.clientX;
  if(!g.dragging&&Math.abs(t.clientX-g.startX)>7){g.dragging=true;suppressTabClick=true;dock.classList.add('dragging')}
  if(g.dragging){if(e.cancelable)e.preventDefault();queuePaint(dockIndexAt(t.clientX,g.rect))}
}
function touchEndDock(e){
  const g=touchDock;if(!g)return;
  const t=findTouch(e.changedTouches,g.id);if(t)g.lastX=t.clientX;
  touchDock=null;if(!g.dragging)return;
  if(paintFrame){cancelAnimationFrame(paintFrame);paintFrame=0}
  setPage(nearestPage(dockIndexAt(g.lastX,g.rect)));
  suppressTabClick=true;setTimeout(()=>suppressTabClick=false,180);dock.classList.remove('dragging');
}
dock.addEventListener('touchstart',touchStartDock,{passive:true});
dock.addEventListener('touchmove',touchMoveDock,{passive:false});
dock.addEventListener('touchend',touchEndDock,{passive:true});
dock.addEventListener('touchcancel',touchEndDock,{passive:true});

// Keyboard navigation for desktop preview.
document.addEventListener('keydown',e=>{
  if(e.altKey&&e.key==='ArrowRight')setPage(active+1);
  if(e.altKey&&e.key==='ArrowLeft')setPage(active-1);
});

function scrollChatToLatest(){
  const page=document.querySelector('.chat-page');
  requestAnimationFrame(()=>page.scrollTo({top:page.scrollHeight,behavior:reducedMotion()?'auto':'smooth'}));
}
function startChat(){document.querySelector('.chat-page').classList.add('chat-started');scrollChatToLatest()}
let engineStatus={nativeReady:false,serverActive:false,model:'',host:'127.0.0.1',port:8080};
let history=[],assistantTarget=null,busy=false;
const settingIds=['contextSize','predictTokens','threads','threadsBatch','temperature','topP','repeatPenalty'];
const bridge=()=>window.HamrahAndroid||null;
function nativeCall(name,...args){
  const b=bridge();if(!b||typeof b[name]!=='function')throw new Error('Android native bridge is unavailable.');
  return b[name](...args);
}
function setConnection(text,state='idle'){
  $('statusText').textContent=text;
  $('connectionState').dataset.state=state;
}
function setChatEnabled(enabled){
  $('prompt').disabled=!enabled||busy;
  $('sendButton').disabled=!enabled||busy;
  $('stopButton').disabled=!engineStatus.serverActive;
}
function updateModelName(){
  $('activeModelName').textContent=engineStatus.model||'No model loaded';
}
function updateActivity(){
  const running=!!engineStatus.serverActive;
  $('engineBadge').textContent=running?'RUNNING':'STOPPED';
  $('engineStatusValue').textContent=running?'Running':'Stopped';
  $('engineMeter').style.width=running?'100%':'0%';
  $('engineStatusDetail').textContent=running
    ?'llama.cpp is accepting local chat requests.'
    :(engineStatus.nativeReady?'Load a GGUF model to start llama.cpp.':'Native inference library is unavailable.');
  $('activityModel').textContent=engineStatus.model||'None';
  $('activityHost').textContent=engineStatus.host||'127.0.0.1';
  $('activityPort').textContent=String(engineStatus.port||8080);
}
function formatBytes(bytes){
  const n=Number(bytes);if(!Number.isFinite(n)||n<=0)return 'GGUF model';
  return n>=1024**3?(n/1024**3).toFixed(2)+' GB':(n/1024**2).toFixed(0)+' MB';
}
function renderModels(list){
  const models=Array.isArray(list)?list:[];
  $('modelTotal').textContent=models.length+' model'+(models.length===1?'':'s');
  const root=$('modelList');root.replaceChildren();
  if(!models.length){
    const empty=document.createElement('div');empty.className='empty-state';
    empty.textContent='No GGUF models installed yet. Import a model to get started.';
    root.append(empty);return;
  }
  models.forEach(model=>{
    const row=document.createElement('div');row.className='model-entry';
    const load=document.createElement('button');load.type='button';
    load.className='model-item'+(model.active?' selected':'');
    const avatar=document.createElement('span');avatar.className='model-avatar';
    avatar.textContent=(model.name||'AI').replace(/\.gguf$/i,'').trim().slice(0,1).toUpperCase()||'AI';
    const copy=document.createElement('span');copy.className='model-item-copy';
    const title=document.createElement('b');title.textContent=model.name;
    const meta=document.createElement('small');meta.textContent=formatBytes(model.sizeBytes)+(model.active?' · Selected':' · Tap to load');
    copy.append(title,meta);
    const mark=document.createElement('span');mark.className='selected-mark';mark.textContent='✓';
    load.append(avatar,copy,mark);load.addEventListener('click',()=>loadModel(model.name));row.append(load);
    const remove=document.createElement('button');remove.type='button';remove.className='model-delete';
    remove.textContent='×';remove.setAttribute('aria-label','Delete '+model.name);
    remove.addEventListener('click',()=>deleteModel(model.name));row.append(remove);root.append(row);
  });
}
function refresh(){
  try{
    engineStatus=JSON.parse(nativeCall('getEngineStatus'));
    updateModelName();updateActivity();setChatEnabled(engineStatus.serverActive);
    setConnection(engineStatus.serverActive?'Engine ready':(engineStatus.nativeReady?'Engine stopped':'Engine unavailable'),
      engineStatus.serverActive?'ready':(engineStatus.nativeReady?'idle':'error'));
    renderModels(JSON.parse(nativeCall('getModelCatalog')));
    loadSettingsFromNative();
  }catch(e){setConnection('Bridge error','error');showToast('Could not read Android engine state: '+e.message)}
}
function importModel(){try{nativeCall('pickModel')}catch(e){showToast(e.message)}}
function loadModel(name){
  try{
    const result=nativeCall('loadModel',name);
    if(!String(result).includes('queued'))throw new Error(result||'Could not load model.');
    setConnection('Loading model…','loading');showToast('Loading '+name+'…');
  }catch(e){showToast(e.message)}
}
function deleteModel(name){
  if(!window.confirm('Delete '+name+' from this device?'))return;
  try{
    const result=nativeCall('deleteModel',name);
    if(!String(result).includes('queued'))throw new Error(result||'Could not delete model.');
    showToast('Deleting '+name+'…');
  }catch(e){showToast(e.message)}
}
function addMessage(role,text=''){
  const node=document.createElement('div');node.className='message '+role;node.textContent=text;
  $('messages').append(node);return node;
}
function sendMessage(value){
  const text=(value||'').trim();
  if(!text||!engineStatus.serverActive||busy)return;
  history.push({role:'user',content:text});addMessage('user',text);
  $('prompt').value='';$('prompt').style.height='auto';startChat();
  assistantTarget=addMessage('assistant','');assistantTarget.classList.add('generating');
  busy=true;setChatEnabled(true);
  try{
    const result=nativeCall('sendMessage',JSON.stringify(history));
    if(result!=='Message queued.')throw new Error(result||'Could not queue chat request.');
  }catch(e){
    history.pop();assistantTarget.remove();assistantTarget=null;busy=false;
    setChatEnabled(engineStatus.serverActive);showToast(e.message);return;
  }
  scrollChatToLatest();
}
function onChatToken(token){if(assistantTarget){assistantTarget.textContent+=token;scrollChatToLatest()}}
function onChatComplete(){
  if(assistantTarget){
    assistantTarget.classList.remove('generating');
    history.push({role:'assistant',content:assistantTarget.textContent});
  }
  assistantTarget=null;busy=false;setChatEnabled(engineStatus.serverActive);scrollChatToLatest();
}
function onChatError(message){
  if(assistantTarget){
    assistantTarget.classList.remove('generating');
    if(!assistantTarget.textContent)assistantTarget.textContent='Error: '+message;
  }
  assistantTarget=null;busy=false;setChatEnabled(engineStatus.serverActive);showToast(message);
}
function onServerStarting(name){
  engineStatus.serverActive=false;engineStatus.model=name||engineStatus.model;
  updateModelName();updateActivity();setChatEnabled(false);setConnection('Loading model…','loading');
  $('prompt').placeholder='Loading model…';
}
function onServerReady(name){
  engineStatus.serverActive=true;engineStatus.nativeReady=true;engineStatus.model=name||engineStatus.model;
  updateModelName();updateActivity();setChatEnabled(true);$('prompt').placeholder='Message your model…';
  setConnection('Engine ready','ready');renderModelsFromBridge();showToast('Model loaded. You can start chatting.');
}
function onServerError(message){
  engineStatus.serverActive=false;updateActivity();setChatEnabled(false);
  setConnection('Engine error','error');$('prompt').placeholder='Load a model to start chatting…';showToast(message);
}
function onServerStopped(){
  engineStatus.serverActive=false;updateActivity();setChatEnabled(false);
  setConnection('Engine stopped','idle');$('prompt').placeholder='Load a model to start chatting…';
  renderModelsFromBridge();showToast('Engine stopped.');
}
function onModelLoading(message){setConnection(message||'Importing model…','loading');showToast(message||'Importing model…')}
function onModelCopyProgress(percent){setConnection('Importing '+percent+'%','loading')}
function onModelError(message){onServerError(message)}
function renderModelsFromBridge(){try{renderModels(JSON.parse(nativeCall('getModelCatalog')))}catch(e){console.warn(e)}}
function loadSettingsFromNative(){
  try{
    const settings=JSON.parse(nativeCall('getEngineSettings'));
    settingIds.forEach(id=>{if(settings[id]!==undefined)$(id).value=settings[id]});
  }catch(e){console.warn('Could not load engine settings',e)}
}
function saveEngineSettings(){
  const settings={};
  for(const id of settingIds){
    const el=$(id),value=Number(el.value);
    if(!Number.isFinite(value)||value<Number(el.min)||value>Number(el.max)){
      showToast('Check the '+id+' value.');el.focus();return;
    }
    settings[id]=value;
  }
  try{
    const result=nativeCall('restartEngine',JSON.stringify(settings));
    showToast(result||'Settings saved.');setConnection('Applying settings…','loading');
  }catch(e){showToast(e.message)}
}
function applyPrefs(){
  document.body.classList.toggle('light',!$('darkToggle').checked);
  document.body.classList.toggle('large-text',$('largeText').checked);
  document.body.classList.toggle('reduce-motion',$('reduceMotion').checked);
  renderProgress(progress,false);
  try{
    localStorage.setItem('hamrahai-native-prefs',JSON.stringify({
      darkToggle:$('darkToggle').checked,largeText:$('largeText').checked,reduceMotion:$('reduceMotion').checked
    }));
  }catch(_){}
}
try{
  const saved=JSON.parse(localStorage.getItem('hamrahai-native-prefs')||'null');
  if(saved)for(const id of ['darkToggle','largeText','reduceMotion'])if(typeof saved[id]==='boolean')$(id).checked=saved[id];
}catch(_){}
['darkToggle','largeText','reduceMotion'].forEach(id=>$(id).addEventListener('change',applyPrefs));
applyPrefs();
$('importButton').addEventListener('click',importModel);
$('welcomeImport').addEventListener('click',importModel);
$('importModel').addEventListener('click',importModel);
$('activeModelCard').addEventListener('click',e=>{if(!e.target.closest('#stopButton'))setPage(1)});
$('composer').addEventListener('submit',e=>{e.preventDefault();sendMessage($('prompt').value)});
$('prompt').addEventListener('input',()=>{
  $('prompt').style.height='auto';$('prompt').style.height=Math.min($('prompt').scrollHeight,120)+'px';
});
$('prompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('composer').requestSubmit()}});
document.querySelectorAll('[data-prompt]').forEach(button=>button.addEventListener('click',()=>{
  if(!engineStatus.serverActive){showToast('Load a model before chatting.');setPage(1);return}
  $('prompt').value=button.dataset.prompt;sendMessage(button.dataset.prompt);
}));
$('stopButton').addEventListener('click',()=>{
  try{
    const result=nativeCall('stopServer');
    if(String(result).includes('queued'))setConnection('Stopping engine…','loading');else showToast(result);
  }catch(e){showToast(e.message)}
});
$('saveEngineSettings').addEventListener('click',saveEngineSettings);
$('resetSettings').addEventListener('click',()=>{
  $('darkToggle').checked=true;$('largeText').checked=false;$('reduceMotion').checked=false;
  applyPrefs();showToast('Appearance reset');
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
window.addEventListener('resize',()=>setPage(active,false));
window.HamrahApp={
  refresh,showError:showToast,onNativeReady:refresh,onServerStarting,onServerReady,onServerError,
  onServerStopped,onModelLoading,onModelCopyProgress,onModelError,onChatToken,onChatComplete,onChatError
};
setConnection('Connecting…','loading');setChatEnabled(false);renderProgress(0,false);refresh();
})();
