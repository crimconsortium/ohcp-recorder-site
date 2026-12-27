'use strict';
const bank=window.PROTOCOL, el=id=>document.getElementById(id);
let item, mode='recorded', shown=[], busy=false;
const text=(id,value)=>{el(id).textContent=value};
const visible=(id,show)=>{el(id).hidden=!show};
function lock(value){
  busy=value;
  for(const b of document.querySelectorAll('main button,main input'))b.disabled=value;
}
function warn(message){text('problem',message);visible('problem',true)}
let recorder=null,take=null,playURL=null;
const recordingMode=()=>mode==='recorded';
function resetTake(){
  el('listen').pause();el('listen').removeAttribute('src');el('listen').load();
  if(playURL)URL.revokeObjectURL(playURL);
  playURL=null;take=null;
  visible('reviewTake',false);visible('record',true);
  text('record','Start recording');el('record').classList.remove('active');
  text('clock','0:00');el('meter').value=0;text('recordState','Ready');
  text('takeStatus','');text('meterNote','Synthetic voice · stops at '+item.seconds.toFixed(1)+' seconds. You can stop sooner.');
  el('submit').disabled=recordingMode();
  for(const id of ['agree','follow'])el(id).disabled=false;
}
function canMove(){
  if(recorder||busy)return false;
  return !take||confirm('Discard this unsent take and continue?');
}
function finishRecording(data,frames,reason){
  recorder=null;lock(false);
  if(!data){
    resetTake();text('recordState','No take captured');
    text('takeStatus','Nothing sent. Try again in a current browser, or choose Written story.');
    el('record').focus();return;
  }
  take={data,frames,reason};
  for(const id of ['follow'])el(id).disabled=true;
  visible('record',false);visible('reviewTake',true);
  el('listen').src=playURL=URL.createObjectURL(new Blob([data],{type:'audio/wav'}));
  text('recordState',reason==='interrupted'?'Interrupted · partial take':'Ready to review');
  text('meterNote',(frames/16000).toFixed(2)+' seconds · '+data.byteLength.toLocaleString()+' bytes · WAV');
  text('takeStatus',(reason==='interrupted'?'Recording stopped when interrupted. Check the partial audio. ':'')+'Listen to the sample. Finishing the demo clears this take.');
  el('listen').focus();
}
function beginRecording(){
  if(!el('agree').checked){warn('Confirm use of the synthetic voice first.');el('agree').focus();return}
  if(take&&!confirm('Replace the unsent take with a new recording?'))return;
  resetTake();menu(false);visible('problem',false);lock(true);
  text('recordState','Starting…');text('record','Stop recording');el('record').classList.add('active');
  el('record').disabled=false;el('record').focus();
  let tick=-1;
  recorder=new SyntheticRecorder((frames,limit)=>{
    if(tick===Math.floor(frames/1600)&&frames!==limit)return;
    tick=Math.floor(frames/1600);
    if(el('recordState').textContent!=='Recording')text('recordState','Recording');
    const sec=Math.floor(frames/16000);
    text('clock',Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'));el('meter').value=frames/limit;
    if(limit-frames<32000&&!el('meterNote').textContent.startsWith('Ending'))text('meterNote','Ending soon · audio will stop at the end of the clip.');
  },finishRecording,()=>finishRecording(null));
  recorder.start(item);
}
el('record').onclick=()=>recorder?recorder.stop('manual'):beginRecording();
el('erase').onclick=()=>{resetTake();text('takeStatus','Take discarded. Nothing sent.');el('record').focus()};
el('replace').onclick=beginRecording;
el('listen').onerror=()=>{if(take)text('takeStatus','Playback unavailable. Discard and choose Written story.')};
document.addEventListener('visibilitychange',()=>{if(document.hidden){recorder?.stop('interrupted');el('listen').pause()}});
window.addEventListener('pagehide',()=>{recorder?.stop('interrupted');el('listen').pause()});
function menu(open){
  visible('topics',open);el('browse').setAttribute('aria-expanded',String(open));
  text('browse',open?'Close questions':'Browse questions');
}
function next(entry){
  const q=bank.items[(bank.items.indexOf(item)+1)%bank.items.length];
  showQuestion(q,entry);
}
function drawMenu(){
  el('topics').replaceChildren();
  let topic='';
  for(const q of bank.items){
  if(topic!==q.topic){
    topic=q.topic;const h=document.createElement('h2');h.textContent=topic;el('topics').append(h);
  }
  const b=document.createElement('button');b.className='choice';
  b.textContent=q.question;
  b.onclick=()=>showQuestion(q,'browse');el('topics').append(b);
  }
}
el('follow').onclick=()=>{
  const open=el('hints').hidden;
  if(open){
    shown=item.cues;
    el('hints').replaceChildren(...shown.map(c=>{const p=document.createElement('p');p.textContent=c.text;return p}));
  }
  visible('hints',open);el('follow').setAttribute('aria-expanded',String(open));
};

function select(k){
  if(!canMove())return;
  mode=k;resetTake();visible('problem',false);
  el('agree').checked=false;
  visible('allow',recordingMode());visible('deck',recordingMode());visible('words',!recordingMode());
  el('voice').setAttribute('aria-pressed',String(recordingMode()));
  el('writing').setAttribute('aria-pressed',String(!recordingMode()));
}
function showQuestion(q,entry){
  if(!canMove())return;
  resetTake();item=q;menu(false);
  visible('choose',true);visible('next',false);visible('browse',true);
  document.querySelector('.practice').open=false;
  text('q',q.question);text('topic',q.topic);
  visible('follow',!!q.cues.length);visible('hints',false);el('hints').replaceChildren();
  el('follow').setAttribute('aria-expanded','false');
  text('script',q.text);select(mode);
  if(entry!=='start')el('q').focus();
}
el('browse').onclick=()=>menu(el('topics').hidden);
el('voice').onclick=()=>select('recorded');el('writing').onclick=()=>select('text');
el('skip').onclick=()=>next('skip');el('again').onclick=()=>next('another');
function finish(){
  if(busy)return;
  resetTake();menu(false);visible('browse',false);visible('choose',false);visible('next',true);
  el('state').focus();
}
el('submit').onclick=finish;
el('leave').onclick=()=>{if(canMove())finish()};
drawMenu();
item=bank.items.find(q=>q.id===location.hash.slice(1))||bank.items.find(q=>q.id===bank.opening);
showQuestion(item,'start');
