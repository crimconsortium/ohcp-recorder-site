'use strict';
{ // one block: invitation, visit key and pending story are not reachable from other scripts or window
// Invited mode on top of voice.js (real microphone). Without an invitation, or with OHCP_API empty,
// nothing here runs and the page is practice only (labelled "By invitation"). Secrets live in this tab's memory only.
const API=String(window.OHCP_API||'').replace(/\/+$/,'');
const hex=a=>Array.from(new Uint8Array(a),b=>b.toString(16).padStart(2,'0')).join('');
const fresh=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const base=m=>String(m||'').split(';')[0].trim().toLowerCase();
const FAIL='This invitation could not be used. Check the code, or ask OHCP for a new invitation.';
const FINISHED='Finished. Nothing remains in this tab. You can close the page. To send another story later, open your invitation link again.';
const IDLE_END='This visit ended after a period without activity. Nothing remains in this tab. Open your invitation link again to continue.';
const LOST=' One story was not confirmed and may or may not have been received.';
const PAUSED='Submissions are not open right now.';
const EMAIL=/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const preview={privacy:$('privacy').innerHTML,result:$('resultText').innerHTML,submit:$('submit').textContent};
const original={submit:$('submit').onclick,end:$('end').onclick,discard:$('discard').onclick,redo:$('redo').onclick};
// on: invited mode is active. joined: '' (no set in this visit), 'visit' (a together story was sent), 'signin'
let on=false,invitation='',visit=fresh(),joined='',notice=null,limits=null,signin=false,testMode=false,gen=0;
let opener=null,handoff=false,packet=null,busy=false,grouped=false,held=null; // grouped: a together story was received in this visit; held: an unsent take kept across a new invitation code

function api(path,headers={},body,code=invitation){
  return fetch(API+path,{method:'POST',headers:{'X-Invitation':code,...headers},body,cache:'no-store',credentials:'omit',
    referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)});
}
const LOCKED=['again','record','redo','submit','discard','another','browse','follow','skip','send','enroll','back','email','sendCode','changeEmail','code','verifyCode'];
const interlock=()=>{if(handoff)for(const id of LOCKED)$(id).disabled=true};
const hold=v=>{busy=v;for(const id of ['end','again','enroll','retry','email','sendCode','changeEmail','code','verifyCode'])$(id).disabled=v;interlock()};
const CONSENT=['c-receive','c-keep','c-research','keep-separate','keep-together','credit-kind','credit-label','back','email','sendCode','changeEmail','code','verifyCode'];
const lockConsent=v=>{for(const id of CONSENT)$(id).disabled=v;interlock()};

// voice.js hooks
window.OHCP_STATE=p=>{
  // The request block closes when the link that opened it is gone (left review, Discard, Record again, closed help).
  if(opener&&!$('request').hidden&&!opener.offsetParent)closeRequest(false);
  if(!on)return;
  $('end').disabled=busy||!['idle','review','consent','receipt'].includes(p);
  show('timebox',p!=='receipt');show('bar',p!=='receipt');
  if(handoff)menu(false);
  interlock();
};
window.OHCP_CHOOSE=()=>{
  if(!on)return true;
  if(handoff)return false;
  resetSignin();packet=null;return true;
};

// Preview and invited texts
function mode(invited){
  on=invited;
  say('mode',invited?'Invited':'By invitation');closeRequest(false);
  show('helpPreview',!invited);show('helpInvited',invited);show('fullNotice',invited);
  show('timebox',true);show('bar',true);
  if(invited){
    say('privacy',notice.before);say('submit','Continue to send');window.OHCP_REVIEW='Listen back, record again, or continue to send.';
  }else{
    $('privacy').innerHTML=preview.privacy;$('resultText').innerHTML=preview.result;codes();say('submit',preview.submit);delete window.OHCP_REVIEW;
  }
}
function paused(){
  mode(false);
  $('privacy').replaceChildren(Object.assign(document.createElement('strong'),{textContent:PAUSED}),
    ' You can still try the recorder: your recording stays in this tab and is not sent. Please open your invitation link again later.');
  say('resultText',PAUSED+' Your recording is still here to replay. Closing the tab or choosing another question clears it.');
}
// Without an inbox (config.js empty) no code can be checked, so the page offers only the email request.
function codes(){for(const e of document.querySelectorAll('.ifCode'))e.hidden=!API}
codes();
// Request an invitation: one block, shown next to the link that opened it. Nothing is sent by the page.
function openRequest(b){
  const box=$('request');b.closest('p').after(box);box.hidden=false;say('addressStatus','');
  for(const x of document.querySelectorAll('[data-request]'))x.setAttribute('aria-expanded',String(x===b));
  opener=b;$('requestTitle').focus();
}
function closeRequest(focus){
  $('request').hidden=true;for(const x of document.querySelectorAll('[data-request]'))x.setAttribute('aria-expanded','false');
  if(focus&&opener&&opener.offsetParent)opener.focus();opener=null;
}
$('closeRequest').onclick=()=>closeRequest(true);
$('request').onkeydown=e=>{if(e.key==='Escape')closeRequest(true)};
$('copyAddress').onclick=async()=>{
  try{await navigator.clipboard.writeText($('requestAddress').textContent);say('addressStatus','Address copied.')}
  catch{getSelection().selectAllChildren($('requestAddress'));say('addressStatus','Copying did not work here. The address is selected above; copy it from there.')}
};
function enterCode(){
  if(!API)return;
  if(['asking','recording','finishing'].includes(phase)){say('notice','Stop recording first, then enter your invitation code.');return}
  if(!['initial','idle','review','done'].includes(phase)||phase==='review'&&!confirm('Entering a code clears this practice recording. It cannot be sent.'))return;
  clearTake();gate();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-request],[data-code]');if(!b)return;
  if(b.hasAttribute('data-request'))openRequest(b);else if(!on)enterCode();
});
function main(){
  show('gate',false);document.querySelector('main').hidden=false;
  phase='initial';choose(byID(bank.opening),'start');
}

const blank=()=>{
  for(const id of ['c-receive','c-keep','c-research','keep-separate','keep-together'])$(id).checked=false;
  $('pass').value='';
  for(const id of ['receiptId','receiptRef','copyStatus','receiptText','receiptTitle','sendHint'])say(id,'');
  handoff=false;show('handoff',false);joined='';grouped=false;visit=fresh();resetSignin();
  $('credit-kind').value='none';$('credit-label').value='';credit();
  for(const id of ['consentTake','info','notice','alert','idleText'])say(id,'');
  show('returnBox',false);show('retry',false);say('again','Another story');$('reconnect').open=false;lockConsent(false);
  if(notice)say('t-together',notice.together);
  // The next visitor starts at the opening question with cues collapsed.
  const keep=packet;phase='initial';choose(byID(bank.opening),'start');packet=keep;state('initial','Microphone off');
};
// One sign-in component. It sits in the send step and moves to the receipt for "add stories later".
// A code belongs to the address it was requested for: the address is locked until "Use a different address".
// unsettled: a verify answer was lost, so the page does not know yet whether this visit is signed in.
let requested='',unsettled=false;
function unlockEmail(){
  requested='';unsettled=false;$('email').readOnly=false;$('sendCode').disabled=busy;show('changeEmail',false);
  $('code').value='';$('code').disabled=false;say('verifyCode','Sign in');show('codeRow',false);interlock();
}
// While unsettled only Finish works: no send, no leaving the take, no new address.
const freeze=()=>{$('sendCode').disabled=busy||!!requested;if(unsettled)for(const id of ['send','back','again','changeEmail','code'])$(id).disabled=true;interlock()};
function resetSignin(){
  $('reconnect').append($('signin'));unlockEmail();
  $('email').value='';say('signinStatus','');show('emailRow',true);show('signin',true);
  show('reconnect',signin&&joined!=='signin');show('signedNote',joined==='signin');
}

// Gate
function gate(message){
  closeRequest(false);
  show('gate',true);document.querySelector('main').hidden=true;show('idle',false);$('unlock').disabled=false;
  if(notice)say('linkNotice',notice.link);
  say('mode','Invitation');say('gateStatus',message||'');$('pass').value='';$('pass').focus();
}
async function unlock(){
  if($('unlock').disabled)return;
  const code=$('pass').value.replace(/[\s-]/g,'').toUpperCase(),g=++gen;
  if(!API){paused();main();say('notice',PAUSED);return}
  $('unlock').disabled=true;say('gateStatus','Checking invitation…');
  let data=null,reached=false;
  try{
    if(/^[A-F0-9]{20}$/.test(code)){
      const r=await api('/api/open',{},undefined,code);reached=true;
      if(r.ok)data=await r.json();
    }else reached=true;
  }catch{}
  if(g!==gen)return;
  $('unlock').disabled=false;
  const n=data?.notice;
  if(!n||typeof n.version!=='string'||!['open','paused'].includes(data.intake)){
    say('gateStatus',reached?FAIL:'The invitation could not be checked. Check your internet connection, then choose Continue again.');
    if(reached)$('pass').value='';$('pass').focus();return;
  }
  notice=n;limits=data.limits||{seconds:300,bytes:12000000};signin=data.signin===true;testMode=data.test===true;
  if(data.intake==='paused'&&!(packet&&!packet.done&&!packet.final)&&!held){
    invitation='';drop();$('pass').value='';say('gateStatus','');paused();main();say('notice',PAUSED+' Nothing will be sent.');$('q').focus();return;
  }
  invitation=code;active();mode(true);
  $('pass').value='';say('gateStatus','');show('gate',false);document.querySelector('main').hidden=false;
  for(const k of ['receive','keep','research','separate','together'])say('t-'+k,notice[k]);
  say('h-separate',notice.separate_help);say('h-together',notice.together_help);
  say('h-credit',notice.credit_help);say('signinHelp',notice.signin_help+(testMode?' Test service: use an invented address ending in @example.test; no email is sent.':''));
  say('linkNote',notice.link);say('linkNotice',notice.link);say('helpLink',notice.link);say('send',notice.action);say('consentTitle',notice.action);
  if(packet&&!packet.done&&!packet.final){receipt(false,'Invitation accepted.','Choose Retry to check whether this story was received. It keeps the same story number, so no duplicate can be created.');$('retry').focus()}
  else if(held){packet=null;show('gate',false);restore();if(data.intake==='paused')say('notice',PAUSED+' Your recording is still here. Keep this page open and send it when submissions reopen, or Finish to leave.')}
  else{packet=null;main();resetSignin();$('q').focus()}
}
$('unlock').onclick=unlock;
$('pass').onkeydown=e=>{if(e.key==='Enter')unlock()};
$('toPreview').onclick=()=>{
  if(busy||(packet&&!packet.done&&!packet.final||held)&&!confirm('Leave without sending? Your recording that has not been confirmed will be cleared.'))return;
  gen++;invitation='';packet=null;drop();notice=null;clearTake();blank();mode(false);main();
};
// A 403 may mean a different person now holds the device: start a new visit, keep only a pending retry.
// An unsent take is kept (not sent anywhere) so the person can continue with a new code; Finish or idle end clears it.
function regate(){
  gen++;hold(false);invitation='';
  if(packet&&(packet.done||packet.final))packet=null;
  if(!packet&&take&&!current){held={take,url,item,route};take=null;url=null}else if(!packet)held=null;
  clearTake();blank();say('receiptId','');
  gate(FAIL+(packet?' Your recording is still here, not yet confirmed. Enter a new invitation code, then choose Retry.':
    held?' Your recording is still here and has not been sent. Enter a new invitation code to continue.':''));
}
function restore(){
  const k=held;held=null;phase='initial';choose(k.item,k.route);
  take=k.take;url=k.url;take.seen=false;take.picked=false;player.src=url;
  say('timer',clock(take.meta.elapsed_seconds));say('info',take.meta.elapsed_seconds.toFixed(1)+' seconds');
  state('review','Microphone off · review');say('notice','Your recording is still here. Listen back, record again, or continue to send.');$('submit').focus();
}
const drop=()=>{if(held){URL.revokeObjectURL(held.url);held=null}};

// Review and send step
$('discard').onclick=e=>{if(on&&(busy||handoff))return;original.discard(e);if(on&&!take)resetSignin()};
$('redo').onclick=e=>{if(on&&(busy||handoff))return;original.redo(e);if(on&&!take)resetSignin()};
$('submit').onclick=e=>{if(!on)return original.submit(e);if(!handoff&&phase==='review'&&take)consent()};
// Nothing is preselected for a new take; Back keeps this take's choices.
function consent(){
  player.pause();
  if(!take.seen){
    take.seen=true;
    for(const id of ['c-receive','c-keep','c-research','keep-together'])$(id).checked=false;$('keep-separate').checked=true;
    $('credit-kind').value='none';$('credit-label').value='';credit();
    $('reconnect').open=false;resetSignin();
  }else{$('reconnect').append($('signin'));if(joined==='signin'){show('reconnect',false);show('signedNote',true)}}
  say('t-together',joined?'Keep with my other stories from this visit':notice.together);
  if(joined&&!take.picked)$('keep-together').checked=true;
  say('consentTake','Question: '+item.question+' · Your recording: '+take.meta.elapsed_seconds.toFixed(0)+' seconds');
  lockConsent(false);state('consent','Microphone off · ready to send');say('notice','');say('alert','');ready();$('consentTitle').focus();
  if(joined==='signin')recheck(true);
}
// One story set has one active visit: a sign-in elsewhere replaces this one. Ask before showing the note and before each send.
// Returns true when this visit's sign-in state is unchanged (or unknown), false when it changed and the page was updated.
async function recheck(auto){
  if(!signin)return true;
  const g=gen,was=joined==='signin';
  if(was)show('signedNote',false);
  const now=await signedState(g);
  if(g!==gen||now===undefined)return false;
  if(auto&&phase!=='consent'){if(was&&now!==false)show('signedNote',joined==='signin');return false}
  if(now===403){regate();return false}
  if(now===null){say('sendHint','Your sign-in could not be checked. Check the connection, then choose '+notice.action+' again.');return false}
  if(now===was){show('signedNote',was);return true}
  // A sign-in elsewhere took this visit's set with it, so this visit starts a new set if the person keeps stories together.
  if(!now)grouped=false;
  joined=now?'signin':'';say('signinStatus','');
  show('reconnect',!now);show('signedNote',now);
  if(phase==='consent')say('t-together',joined?'Keep with my other stories from this visit':notice.together);
  say('sendHint',now?'This visit is now signed in. Check your choices, then send.':'This visit is no longer signed in, because the same email address was used to sign in somewhere else. Sign in again to keep this story with your earlier ones, or send it without signing in.');
  return false;
}
function credit(){
  const kind=$('credit-kind').value;
  show('credit-label',kind!=='none');show('credit-label-text',kind!=='none');
  say('credit-label-text',kind==='real'?'Your name as you would like it shown':'The pseudonym you would like used');
  ready();
}
const label=()=>$('credit-label').value.normalize('NFC').trim();
const labelOk=()=>{const l=label();return $('credit-kind').value==='none'||l.length>=1&&l.length<=80&&!/[\p{Cc}\u2028\u2029]/u.test(l)};
const tooBig=()=>take&&take.blob.size>(limits?.bytes||12000000);
function ready(){
  if(phase!=='consent')return;
  const boxes=$('c-receive').checked&&$('c-keep').checked,kept=$('keep-separate').checked||$('keep-together').checked;
  // Incomplete is aria-disabled, not disabled, so a tap still explains what is missing.
  $('send').disabled=handoff||busy||unsettled;
  $('send').setAttribute('aria-disabled',String(!boxes||!kept||!labelOk()||!!tooBig()));
  say('sendHint',busy?'':tooBig()?'This recording is too large to send. Go back and record a shorter answer.':
    !boxes?'To send, tick the first two permission boxes.':!kept?'To send, choose whether to keep this story separate or together with your others.':
    !labelOk()?'Type the name you would like used (up to 80 characters), or choose No name.':'');
}
$('credit-kind').onchange=credit;$('credit-label').oninput=ready;
for(const id of ['c-receive','c-keep','keep-separate','keep-together'])$(id).onchange=()=>{if(take&&id.startsWith('keep'))take.picked=true;ready()};
const pending=v=>{hold(v);lockConsent(v);$('send').disabled=true;if(!v&&phase==='consent')ready();if(!v)freeze()};
$('sendCode').onclick=async()=>{
  if(handoff||busy||$('sendCode').disabled||requested)return;
  const email=$('email').value.trim().toLowerCase();
  if(email.length>254||!EMAIL.test(email)){say('signinStatus','Check the email address. It should look like name@example.org.');$('email').focus();return}
  const g=gen;pending(true);say('signinStatus','Sending a code…');let status=0,j=null;
  try{const r=await api('/api/signin/start',{'X-Visit':visit,'X-Email':encodeURIComponent(email)});status=r.status;if(r.ok)j=await r.json()}catch{}
  if(g!==gen)return;
  pending(false);
  if(status===403){regate();return}
  if(status===200&&j?.sent===true){requested=email;$('email').value=email;$('email').readOnly=true;show('changeEmail',true);show('codeRow',true);$('code').value='';freeze();
    say('signinStatus','If that address can receive email, a 6-digit code is on its way. It works for '+(j.minutes||10)+' minutes. Check your spam folder if it does not arrive. Type the code below.'+(j.simulated?' Test service: no email was sent.':''));$('code').focus();return}
  say('signinStatus',status===422?'That address could not be used. Check it and try again.':status===429?'Too many codes were requested. Wait 15 minutes and try again.':
    status===200?'A code could not be sent right now. You can still send your story without signing in.':'A code could not be requested. Check your connection and try again.');
  $('email').focus();
};
// Ask the receiver whether this visit is signed in: true, false, 403, or null if it cannot be reached.
async function signedState(g){
  for(let i=0;i<2;i++){
    try{
      const r=await api('/api/signin/state',{'X-Visit':visit});
      if(g!==gen)return;
      if(r.status===403)return 403;
      if(r.ok){const j=await r.json();if(typeof j.signed_in==='boolean')return j.signed_in}
    }catch{}
    if(g!==gen)return;
  }
  return null;
}
$('verifyCode').onclick=async()=>{
  if(handoff||busy||$('verifyCode').disabled)return;
  const g=gen;let ok=null;
  if(!unsettled){
    // A code is only ever checked for the address it was requested for; that address cannot be edited meanwhile.
    if(!requested||$('email').readOnly!==true||![requested,''].includes($('email').value.trim().toLowerCase())){unlockEmail();say('signinStatus','Ask for a code for this address first.');$('email').focus();return}
    const code=$('code').value.replace(/\D/g,'');
    if(!/^\d{6}$/.test(code))ok=false;
    else{
      pending(true);say('signinStatus','Checking the code…');
      try{
        const r=await api('/api/signin/verify',{'X-Visit':visit,'X-Code':code});
        if(g!==gen)return;
        if(r.status===403)ok=403;
        else if(r.status===200){const j=await r.json();if(typeof j.confirmed==='boolean')ok=j.confirmed}
      }catch{}
      if(g!==gen)return;
    }
  }
  $('code').value='';if(ok!==false)$('email').value='';
  // Lost or odd answer: never call it wrong; ask whether the visit is signed in.
  if(ok===null){pending(true);ok=await signedState(g);if(g!==gen)return}
  pending(false);
  if(ok===403){regate();return}
  if(ok===null){
    unsettled=true;say('verifyCode','Check again');show('changeEmail',false);freeze();
    say('signinStatus','Sign-in could not be confirmed. Check the connection, then choose Check again.');$('verifyCode').focus();return;
  }
  if(unsettled){unsettled=false;say('verifyCode','Sign in');$('code').disabled=false;show('changeEmail',true);if(phase==='consent')ready();$('back').disabled=false;$('again').disabled=false}
  if(!ok){say('signinStatus','That code did not work. Check it and type it again, or ask for a new one.');$('code').focus();return}
  unlockEmail();$('email').value='';joined='signin';show('emailRow',false);show('codeRow',false);show('enroll',false);
  if(phase==='consent'){say('t-together','Keep with my other stories from this visit');if(!take.picked)$('keep-together').checked=true;ready()}
  say('signinStatus','Signed in. Stories you keep together, during this visit and later, form one private set under this email address.');$('signin').focus();
};
$('changeEmail').onclick=()=>{if(busy||handoff)return;unlockEmail();$('email').value='';say('signinStatus','');$('email').focus()};
$('email').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('sendCode').click()}};
$('code').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('verifyCode').click()}};
$('back').onclick=()=>{if(!handoff&&phase==='consent'&&!busy&&!$('back').disabled){state('review','Microphone off · review');say('notice','Your recording is still here.');$('submit').focus()}};
$('send').onclick=async()=>{
  if(handoff||phase!=='consent'||!take||busy||$('send').disabled)return;
  ready();if($('send').disabled)return;
  if($('send').getAttribute('aria-disabled')==='true'){
    const miss=!$('c-receive').checked?'c-receive':!$('c-keep').checked?'c-keep':!labelOk()?'credit-label':tooBig()?'back':'keep-separate';
    $(miss).focus();return;
  }
  const g=gen,t=take;hold(true);lockConsent(true);$('send').disabled=true;say('state','Preparing…');
  const same=$('keep-together').checked||joined==='signin'?await recheck():true;
  if(g!==gen||take!==t)return;
  if(!same){hold(false);lockConsent(false);state('consent','Microphone off · ready to send');const h=$('sendHint').textContent;ready();say('sendHint',h);$('send').focus();return}
  const choice=$('keep-together').checked?'together':'separate',kind=$('credit-kind').value,m=t.meta;
  const meta={schema:'ohcp-recorder/1',prompt:m.prompt,
    capture:{mode:'microphone',mime:m.mime,bytes:t.blob.size,stop:m.stop,started_utc:m.started_utc,ended_utc:m.ended_utc,elapsed_seconds:m.elapsed_seconds},
    permission:{version:notice.version,statements:{receive:notice.receive,keep:notice.keep,research:notice.research},
      choices:{receive:true,keep:true,research:$('c-research').checked},release:false,confirmed_utc:now(),action:notice.action},
    identity:{choice,credit:{kind,label:kind==='none'?null:label()}}};
  // The packet is frozen: retries send the same ID, bytes, meta and visit key.
  let body=null,sum='';
  try{body=await t.blob.arrayBuffer();sum=hex(await crypto.subtle.digest('SHA-256',body))}catch{}
  if(g!==gen||take!==t)return;
  if(!sum){hold(false);lockConsent(false);state('consent','Microphone off · ready to send');ready();say('alert','This recording could not be prepared. Nothing was sent. Try again, or record again.');return}
  packet={id:crypto.randomUUID(),body,sum,meta,choice,visit:choice==='together'?visit:'',joined,done:false,final:false};
  transfer();
};
function receipt(confirmed,title,text){
  state('receipt',confirmed?'Microphone off · received':'Microphone off · not confirmed');
  say('receiptTitle',title);say('receiptText',text);say('receiptId',packet.id);say('receiptRef',packet.id.slice(0,8));say('copyStatus','');
  // The story number is shown only for a story OHCP confirmed it holds; retries reuse it silently.
  for(const id of ['receiptShort','receiptHelp','copyRow','receiptFull'])show(id,confirmed);
  show('retry',!confirmed&&!packet.final);show('reviewAgain',!confirmed&&packet.final&&!!take&&!packet.stale);
  resetSignin();
  show('returnBox',signin&&confirmed&&packet.choice==='together'&&packet.visit===visit&&joined!=='signin');show('enroll',true);
  say('again',confirmed||packet.final?'Another story':'Leave without retrying');$('receiptTitle').focus();
}
// XMLHttpRequest, not fetch, so the page can show upload progress. Timeout scales with size: at least
// 120 seconds, and enough for about 8 KB per second (a weak phone connection).
function upload(p,progress){
  return new Promise(done=>{
    const x=new XMLHttpRequest();
    x.open('POST',API+'/api/submit/'+p.id);x.timeout=Math.max(120000,p.body.byteLength/8);x.withCredentials=false;
    x.setRequestHeader('X-Invitation',invitation);x.setRequestHeader('Content-Type',p.meta.capture.mime);
    x.setRequestHeader('X-Meta',encodeURIComponent(JSON.stringify(p.meta)));x.setRequestHeader('X-Original-SHA256',p.sum);
    if(p.visit)x.setRequestHeader('X-Visit',p.visit);
    x.upload.onprogress=e=>{if(e.lengthComputable&&e.total)progress(e.loaded/e.total)};
    x.upload.onload=()=>progress(1);
    x.onload=()=>{let j=null;try{j=JSON.parse(x.responseText)}catch{}done({status:x.status,json:j})};
    x.onerror=x.ontimeout=x.onabort=()=>done(null);
    x.send(p.body);
  });
}
async function transfer(){
  const g=gen,p=packet;
  p.tries=(p.tries||0)+1;hold(true);lockConsent(true);$('send').disabled=true;show('retry',false);
  say('notice','Sending your recording. Keep this page open. On a phone connection this can take a few minutes.');
  // The status line is announced by screen readers, so it changes only at milestones; the bar moves smoothly.
  let step=-1;$('bar').setAttribute('aria-label','Sending recording');
  const progress=f=>{if(g!==gen||packet!==p)return;$('bar').value=f;
    const s=f>=1?4:Math.floor(f*4);if(s===step)return;step=s;
    say('state',s<4?'Sending… '+s*25+'%':'Sent · waiting for the receipt…')};
  progress(0);
  let r=null;
  // Busy: the inbox takes one upload per invitation at a time. Wait and try again a few times with the same story.
  for(const wait of [3000,8000,15000,0]){
    r=invitation?await upload(p,progress):null;
    if(g!==gen||packet!==p)return;
    if(!(r&&r.status===503&&r.json?.reason==='busy')||!wait)break;
    step=-1;progress(0);say('state','Inbox busy · trying again…');say('notice','The OHCP inbox is busy for a moment. Trying again automatically. Keep this page open.');
    await new Promise(ok=>setTimeout(ok,wait));
    if(g!==gen||packet!==p)return;
  }
  const result=r&&r.status===200?r.json:null;
  hold(false);lockConsent(false);$('bar').value=0;$('bar').setAttribute('aria-label','Recording limit used');say('notice','');
  if(r&&r.status===403){receipt(false,'Not confirmed yet.',(p.unknown?'We could not confirm whether this arrived. Retry to check; it will not send a second copy. ':'')+'This invitation can no longer be used. Enter a new code, then choose Retry.');regate();return}
  // unknown: an earlier try may have been stored, so later answers must not say it was not received.
  const unknown=p.unknown;
  if(r&&r.status===503&&r.json?.reason==='paused'){
    receipt(false,unknown?'Not confirmed yet.':'Not sent yet.',(unknown?'We could not confirm whether this arrived. Retry to check; it will not send a second copy. ':'')+PAUSED+' OHCP has paused submissions for now. Your recording is still in this tab. Retry later, or Finish to leave.');return;
  }
  if(r&&r.status===503&&r.json?.reason==='busy'){
    receipt(false,unknown?'Not confirmed yet.':'Not sent yet.',(unknown?'We could not confirm whether this arrived. Retry to check; it will not send a second copy. ':'')+'The OHCP inbox is busy right now. Your recording is still in this tab. Wait a minute, then choose Retry.');return;
  }
  if(!r||r.status===408||r.status>=500||(r.status===200&&!result)){
    p.unknown=true;
    receipt(false,'Not confirmed yet.','The connection was lost before a receipt came back. We could not confirm whether this arrived. Retry to check; it will not send a second copy. Your recording is still in this tab.');return;
  }
  // Only a definite rejection of a first try is final. After an ambiguous try, or for any other reply, keep the same number.
  if(r.status!==200&&(unknown||![409,413,422,429].includes(r.status))){
    p.unknown=true;receipt(false,'Not confirmed yet.','The OHCP inbox gave an unexpected reply. We could not confirm whether this arrived. Retry to check; it will not send a second copy. Your recording is still in this tab.');return;
  }
  if(r.status!==200){
    const why={409:'Another story already uses the reference this page chose. Nothing was overwritten.',413:'The recording was too large or incomplete.',
      429:'The OHCP inbox is full for now.',422:{permission:'The notice changed after this page opened, so this recording cannot be sent from here. Finish, then open your invitation link again and record your story with the new notice.',
        audio:'This recording format could not be accepted. Try recording again, or use another browser.'}[r.json?.reason]||'The story details could not be accepted.'}[r.status]||'The OHCP inbox could not accept this story.';
    p.final=r.status!==429;p.stale=r.status===422&&r.json?.reason==='permission';receipt(false,'Not accepted.',why+(!p.final?' Choose Retry later.':unknown?' If an earlier try arrived, it is kept unchanged.':' Nothing was kept.')+(p.final&&take&&r.json?.reason!=='permission'?' Your recording is still here: choose Back to your recording to change your choices and send it again.':''));return;
  }
  if(result.id!==p.id||result.state!=='received'||result.sha256!==p.sum||result.bytes!==p.body.byteLength||base(result.mime)!==base(p.meta.capture.mime)||
     result.item!==p.meta.prompt.item||result.version!==p.meta.prompt.version||result.kept!==p.choice){
    p.unknown=true;receipt(false,'Not confirmed yet.','The reply did not match this story. We could not confirm whether this arrived. Retry to check; it will not send a second copy.');return;
  }
  p.done=true;
  const current=p.visit&&p.visit===visit;
  if(current&&!joined)joined='visit';
  const signed=result.signed_in===true;
  if(current&&p.choice==='together'){grouped=true;joined=signed?'signin':'visit'}
  const kept=p.choice==='separate'?'Kept separate from any other story.':
    signed?'Kept together privately with your other stories under your email sign-in.':
    p.joined==='signin'?'Kept together privately. This visit is no longer signed in, so it may not be with your earlier stories; sign in again to add it to them.':
    p.joined?'Kept together privately with your other stories from this visit.':
    'Kept together privately: later stories you choose to keep together during this visit will join it.';
  receipt(true,'Story received.',(result.existing?'This story had already arrived; no duplicate was created. ':'OHCP received your complete recording for private review. It is not public. ')+kept);
  clearTake();
}
$('copyId').onclick=async()=>{
  const id=$('receiptId').textContent;if(!id)return;
  try{await navigator.clipboard.writeText(id);say('copyStatus','Copied. Paste it into a note or an email to yourself.')}
  catch{getSelection().selectAllChildren($('receiptId'));say('copyStatus','Copying did not work here. The full number is selected below; copy it from there, or write down the short number.')}
};
$('reviewAgain').onclick=()=>{if(busy||handoff||!take||!packet?.final)return;packet=null;take.seen=false;take.picked=false;resetSignin();state('review','Microphone off · review');say('notice','Your recording is still here.');$('submit').focus()};
$('retry').onclick=()=>{if(packet&&!packet.done&&!busy&&!handoff)transfer()};
$('enroll').onclick=()=>{
  if(busy||handoff)return;
  resetSignin();$('returnBox').append($('signin'));show('enroll',false);$('email').focus();
};
$('again').onclick=()=>{
  if(handoff||busy||packet&&!packet.done&&!packet.final&&!confirm('Leave without retrying? This story may not have been received, and the recording will be cleared.'))return;
  if(packet?.final&&take&&!confirm('Leave this recording? It was not accepted and will be cleared.'))return;
  packet=null;resetSignin();say('notice','');next('another');
};
// Finish and the idle rule end the visit completely; the next person needs the link again.
async function close(message){
  const code=invitation,old=visit;
  if(!code&&!packet&&!held)return;
  if(packet&&!packet.done&&!packet.final&&message===IDLE_END)message+=LOST;
  gen++;hold(false);invitation='';packet=null;drop();clearTake();blank();
  phase='initial';state('initial','Microphone off');gate(message);
  if(code)try{await api('/api/visit/end',{'X-Visit':old},undefined,code)}catch{}
}
$('end').onclick=e=>{
  if(!on)return original.end(e);
  if(busy)return;
  if(phase==='receipt'&&packet&&!packet.done&&!packet.final&&!confirm('Finish without retrying? This story may not have been received.'))return;
  if(phase==='receipt'&&packet?.final&&take&&!confirm('Finish and clear this recording? It was not accepted.'))return;
  if(phase!=='receipt'&&take&&!confirm('Finish and discard your recording? It has not been sent and cannot be recovered.'))return;
  close(FINISHED);
};

// Idle guard for shared devices. Never sends anything; it only ends the visit.
let last=Date.now(),hiddenAt=0;
const limit=()=>Number(document.body.dataset.idle)||1200;
function active(){last=Date.now();show('idle',false)}
for(const e of ['pointerdown','pointermove','keydown','focusin','wheel','touchstart'])document.addEventListener(e,ev=>{
  if($('idle').contains(ev.target)||!$('idle').hidden&&e==='pointermove')return;active()},{passive:true});
$('stay').onclick=()=>{active();$('q').focus()};
setInterval(()=>{
  if(!invitation&&!packet&&!held)return;
  if(current||busy||['asking','recording','finishing'].includes(phase)){last=Date.now();return}
  const idle=(Date.now()-last)/1000,max=limit(),warn=max>120?max-60:max/2;
  if(idle>=max){close(IDLE_END);return}
  if(idle>=warn&&$('idle').hidden){
    show('idle',true);say('idleText','This visit will end soon because nothing has happened for a while. Choose Continue to keep going.');
    if(document.activeElement===document.body||!document.activeElement)$('stay').focus();
  }
},1000);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){hiddenAt=Date.now();return}
  if(hiddenAt&&(Date.now()-hiddenAt)/1000>limit()&&!busy)close(IDLE_END);
});
window.addEventListener('pageshow',e=>{if(e.persisted)close(IDLE_END)});

// A link #invite=CODE fills the gate; the fragment leaves the address bar at once.
async function linked(){
  if(!/^#invite(=|$)/.test(location.hash))return;
  const code=location.hash.slice(8).replace(/[^A-Fa-f0-9-]/g,'');
  history.replaceState(null,'',location.pathname+location.search);
  // Never switch with the microphone on: stop first and keep the take for the decision below.
  if(['asking','recording','finishing'].includes(phase)){
    cancel();stop('interrupted');
    for(let i=0;i<60&&['asking','recording','finishing'].includes(phase);i++)await new Promise(ok=>setTimeout(ok,100));
    if(['asking','recording','finishing'].includes(phase))return;
  }
  if(!API){paused();say('notice',PAUSED+' Nothing will be sent.');return}
  if(!on){
    if(take&&!confirm('Opening an invitation clears this practice recording. It cannot be sent.'))return;
    clearTake();gate();if(code){$('pass').value=code;unlock()}return;
  }
  // A different invitation never joins this visit: end it completely first, then open the new one as a new visit.
  const norm=code.replace(/-/g,'').toUpperCase();
  if(!norm||norm===invitation)return;
  // Mid-request, or already handed off: the new code is dropped, and this visit can only be finished.
  if(busy||handoff){handoff=true;show('handoff',true);interlock();menu(false);return}
  // Waiting at the gate after a 403 with a kept recording: the new link is the new code for it.
  if(!invitation&&!$('gate').hidden&&(held||packet&&!packet.done&&!packet.final)){if(norm){$('pass').value=norm;unlock()}return}
  const unsent=!!take||current||packet&&!packet.done&&!packet.final;
  if(unsent&&!confirm('Opening another invitation ends this visit. The recording that has not been sent will be discarded.'))return;
  switching(code);
}
async function switching(code){
  await close('');
  if(!$('gate').hidden&&!invitation){$('pass').value=code;unlock()}
}
window.addEventListener('hashchange',linked);
linked();
}
