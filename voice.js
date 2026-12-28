'use strict';
const bank=window.PROTOCOL;
const $=id=>document.getElementById(id), say=(id,s)=>{$(id).textContent=s}, show=(id,v)=>{$(id).hidden=!v};
const now=()=>new Date().toISOString(), player=$('player'), byID=id=>bank.items.find(q=>q.id===id);
const ready=window.top===window.self&&window.isSecureContext&&navigator.mediaDevices?.getUserMedia&&window.MediaRecorder;
const LIMIT=300, BYTES=10000000;
let item,route,shown=[],phase='initial',request=0,current=null,take=null,url=null;
const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
function state(next,title){
  phase=next;say('state',title);
  const idle=phase==='idle',review=phase==='review';
  show('intro',idle);show('review',review);show('cancel',phase==='asking');show('stop',phase==='recording');
  for(const id of ['browse','follow','skip'])$(id).disabled=!idle;
  $('end').disabled=!(idle||review||phase==='done');
  for(const id of ['submit','discard','redo','another'])$(id).disabled=!review;
  $('record').disabled=!ready;
  show('consent',phase==='consent');show('receipt',phase==='receipt');
  if(!idle)menu(false);
  window.OHCP_STATE?.(phase);
}
function clearTake(){
  player.pause();player.removeAttribute('src');player.load();
  if(url)URL.revokeObjectURL(url);
  url=null;take=null;$('bar').value=0;say('timer','0:00');say('alert','');say('notice','');
  show('result',false);
}
function menu(open){
  show('questions',open);$('browse').setAttribute('aria-expanded',String(open));say('browse',open?'Close questions':'Browse questions');
}
function choose(q,entry){
  if(!['initial','idle','done','review','receipt'].includes(phase)||window.OHCP_CHOOSE?.()===false)return;
  clearTake();menu(false);item=q;route=entry;shown=[];
  say('q',q.question);say('topic',q.topic);show('follow',!!q.cues.length);$('follow').setAttribute('aria-expanded','false');
  show('hints',false);$('hints').replaceChildren();say('end','Finish');state('idle','Microphone off');
  if(!ready)say('alert','Open this page directly in an up-to-date browser over HTTPS to use your microphone. You can still browse questions.');
  if(entry!=='start')$('q').focus();
}
let group='';
for(const q of bank.items){
  if(group!==q.topic){group=q.topic;const h=document.createElement('h2');h.textContent=group;$('questions').append(h)}
  const b=document.createElement('button');b.textContent=q.question;b.onclick=()=>choose(q,'browse');$('questions').append(b);
}
$('browse').onclick=()=>menu($('questions').hidden);
$('follow').onclick=()=>{
  const open=$('hints').hidden;
  if(open){
    shown=item.cues;
    $('hints').replaceChildren(...shown.map(c=>{const p=document.createElement('p');p.textContent=c.text;return p}));
  }
  show('hints',open);$('follow').setAttribute('aria-expanded',String(open));
};
const next=route=>choose(bank.items[(bank.items.indexOf(item)+1)%bank.items.length],route);
$('skip').onclick=()=>next('skip');
const release=s=>s?.getTracks().forEach(t=>t.stop());
const timed=c=>Math.max(0,performance.now()-c.start)/1000;
function tick(c){
  if(current!==c||phase!=='recording')return;
  const seconds=timed(c);
  say('timer',clock(seconds));$('bar').value=Math.min(1,Math.max(seconds/LIMIT,c.bytes/BYTES));
  const warning=seconds>=LIMIT-30||c.bytes>=BYTES*.85;
  if(warning!==c.warned){
    c.warned=warning;say('notice',warning?'Recording will stop soon. Finish your thought now.':'Your microphone is on. Switching tabs stops the recording. You can stop sooner by choosing Stop recording.');
  }
  if(seconds>=LIMIT||c.bytes>=BYTES*.95)stop(seconds>=LIMIT?'time limit':'size limit');
}
function stop(reason){
  const c=current;
  if(!c||phase!=='recording')return;
  c.reason=reason;c.elapsed=timed(c);c.ended=now();clearInterval(c.tick);
  state('finishing','Stopping…');say('notice','');
  try{if(c.rec.state!=='inactive')c.rec.stop()}catch{c.reason='interrupted'}
  finally{release(c.stream)}
  c.timeout=setTimeout(()=>finish(c,true),4000);
}
function finish(c,incomplete=false){
  if(current!==c)return;
  clearInterval(c.tick);clearTimeout(c.timeout);release(c.stream);current=null;
  if(!c.reason||incomplete)c.reason='interrupted';
  const elapsed=c.elapsed??timed(c);
  const mime=c.parts[0]?.type||c.rec.mimeType||c.mime;
  const blob=new Blob(c.parts,{type:mime});
  if(!blob.size){
    clearTake();state('idle','Microphone off');say('alert','No audio was captured. Check your input device and try again.');return;
  }
  const ext=mime.includes('webm')?'webm':mime.includes('ogg')?'ogg':mime.includes('mp4')?'m4a':'bin';
  take={blob,filename:'voice.'+ext,meta:{...c.meta,ended_utc:c.ended||now(),elapsed_seconds:+elapsed.toFixed(3),stop:c.reason,bytes:blob.size,mime,original:'voice.'+ext}};
  url=URL.createObjectURL(blob);player.src=url;
  say('timer',clock(elapsed));say('info',elapsed.toFixed(1)+' seconds');
  state('review','Microphone off · review');say('notice',window.OHCP_REVIEW||'Listen back or record again.');
  if(c.reason!=='manual')say('alert','Stopped: '+c.reason+'. The take may be partial. Check the audio or record again.');
  if(blob.size>BYTES||elapsed>LIMIT+0.5)say('alert','Stopped: '+c.reason+'. The browser ran past the recording limit. The full available take was retained, not trimmed. Listen to check it.');
  player.focus();
}
function cancel(){
  if(phase!=='asking')return;
  request++;state('idle','Microphone off');say('notice','Request cancelled. Dismiss any remaining browser prompt. No recording will start.');
}
$('cancel').onclick=cancel;
async function begin(event){
  if(!ready||phase!=='idle'||document.hidden)return;
  const ticket=++request;
  const meta={schema:'ohcp-browser-preview/1',source:'temporary browser preview',mode:'microphone',
    prompt:{bank:bank.bank,offered:bank.items.map(i=>[i.id,i.version]),route,item:item.id,version:item.version,question:item.question,displayedCues:shown},
    permission:{version:'browser-preview-v2',affirmative:true,confirmed_utc:now(),action:event.currentTarget.textContent,statement:$('purpose').textContent+' '+$('privacy').textContent+' '+$('terms').textContent,research:false,publication:false,upload:false}};
  state('asking','Waiting for permission');say('alert','');say('notice','Allow microphone access in your browser to start.');$('cancel').focus();
  let stream;
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    if(ticket!==request||phase!=='asking'||document.hidden){release(stream);if(ticket===request)cancel();return}
    const mime=['audio/mp4','audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/webm'].find(m=>MediaRecorder.isTypeSupported?.(m));
    const rec=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),audioBitsPerSecond:96000});
    const c=current={stream,rec,mime,meta,parts:[],bytes:0,start:performance.now()};
    rec.ondataavailable=e=>{if(current===c&&e.data.size){c.parts.push(e.data);c.bytes+=e.data.size;tick(c)}};
    rec.onstop=()=>finish(c);rec.onerror=()=>{if(current===c)stop('recorder error')};
    for(const track of stream.getAudioTracks()){
      track.onended=()=>{if(current===c)stop('microphone disconnected')};
      track.onmute=()=>{if(current===c)stop('microphone muted')};
    }
    meta.started_utc=now();rec.start(500);state('recording','Recording');tick(c);
    c.tick=setInterval(()=>tick(c),150);$('stop').focus();
  }catch(e){
    release(stream);if(ticket!==request)return;current=null;state('idle','Microphone off');say('notice','');
    say('alert',e.name==='NotAllowedError'?'Microphone access was blocked. Check site permissions and system microphone privacy settings, then retry.':e.name==='NotFoundError'?'No microphone found. Connect one and try again.':'Could not start recording. Close other audio apps, check the microphone and try opening this link directly in your browser.');$('record').focus();
  }
};
$('stop').onclick=()=>stop('manual');
const interrupt=()=>{cancel();stop('interrupted');player.pause()};
document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt()});
$('record').onclick=begin;
window.addEventListener('pagehide',()=>{
  request++;
  const c=current;current=null;
  if(c){
    clearInterval(c.tick);clearTimeout(c.timeout);
    c.rec.onstop=c.rec.ondataavailable=c.rec.onerror=null;
    try{if(c.rec.state!=='inactive')c.rec.stop()}catch{}
    release(c.stream);c.parts.length=0;
  }
  clearTake();state('idle','Microphone off');
});
player.onerror=()=>{if(take)say('alert','Playback failed in this browser. Try another browser. Nothing was uploaded.')};
const discard=()=>!take||confirm('Discard your recording? It cannot be recovered.');
$('discard').onclick=()=>{
  if(!discard())return;
  clearTake();state('idle','Microphone off');say('notice','Recording discarded.');$('record').focus();
};
$('redo').onclick=event=>{
  if(phase!=='review'||!confirm('Discard this recording and start recording again with your microphone?'))return;
  clearTake();state('idle','Microphone off');begin(event);
};
$('submit').onclick=()=>{
  if(phase!=='review'||!take)return;
  player.pause();show('result',true);$('result').focus();
};
$('another').onclick=()=>{if(discard())next('another')};
$('end').onclick=()=>{
  if(phase==='done'){choose(byID(bank.opening),'start');return}
  if(!discard())return;
  clearTake();state('done','Microphone off');say('notice','You can close this page. No recording remains here.');say('end','Start over');
};
const linked=byID(location.hash.slice(1));
choose(linked||byID(bank.opening),linked?'direct':'start');
window.addEventListener('hashchange',()=>{const q=byID(location.hash.slice(1));if(q&&phase==='idle')choose(q,'direct')});
