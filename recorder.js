'use strict';
// The only input in this edition is a bundled synthetic AudioBuffer.
// The processor captures the live signal, not a copy of the input file.
const pcmProcessor = `
class PCMWriter extends AudioWorkletProcessor {
  constructor(options){
    super();this.left=options.processorOptions.frames;
  }
  process(inputs,outputs){
    const signal=inputs[0][0];
    if(!signal)return true;
    const n=Math.min(signal.length,this.left);
    const pcm=new Int16Array(n);
    for(let i=0;i<n;i++)pcm[i]=Math.max(-32768,Math.min(32767,Math.round(signal[i]*32768)));
    outputs[0][0].set(signal);
    this.left-=n;
    this.port.postMessage(pcm,[pcm.buffer]);
    return this.left>0;
  }
}
registerProcessor('pcm-writer',PCMWriter);`;

function wavFile(blocks,frames){
  const buf=new ArrayBuffer(44+2*frames),v=new DataView(buf);
  function tag(offset,t){for(let i=0;i<t.length;i++)v.setUint8(offset+i,t.charCodeAt(i))}
  tag(0,'RIFF');v.setUint32(4,36+2*frames,true);tag(8,'WAVEfmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,16000,true);v.setUint32(28,32000,true);
  v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,frames*2,true);
  let pos=44;
  for(const block of blocks)for(const sample of block){v.setInt16(pos,sample,true);pos+=2}
  if(pos!==buf.byteLength)throw Error('Incomplete frames');
  return buf;
}
class SyntheticRecorder {
  constructor(onProgress,onDone,onFailure){
    this.blocks=[];this.frames=0;this.closed=false;
    this.progress=onProgress;this.done=onDone;this.fail=onFailure;
  }
  async start(q){
    try{
      const ctx=this.ctx=new AudioContext({sampleRate:16000});
      if(ctx.sampleRate!==16000||!ctx.audioWorklet)throw Error();
      const raw=Uint8Array.from(atob(window.FIXED_AUDIO[q.audio]),c=>c.charCodeAt(0));
      const moduleURL='data:text/javascript;base64,'+btoa(pcmProcessor);
      // Read the fixed PCM samples with an explicit scale. Decoder normalization
      // can otherwise change positive peaks by one 16-bit step across browsers.
      const wav=new DataView(raw.buffer);
      const tag=i=>String.fromCharCode(...raw.slice(i,i+4));
      if(tag(0)!=='RIFF'||tag(8)!=='WAVE'||tag(12)!=='fmt '||wav.getUint16(20,true)!==1||
         wav.getUint16(22,true)!==1||wav.getUint32(24,true)!==16000||wav.getUint16(34,true)!==16)throw Error();
      let start=12;
      while(start+8<=raw.length&&tag(start)!=='data'){
        const len=wav.getUint32(start+4,true);start+=8+len+(len%2);
      }
      if(tag(start)!=='data'||wav.getUint32(start+4,true)!==raw.length-start-8)throw Error();
      const clip=ctx.createBuffer(1,(raw.length-start-8)/2,16000),channel=clip.getChannelData(0);
      for(let i=0;i<channel.length;i++)channel[i]=wav.getInt16(start+8+i*2,true)/32768;
      await Promise.all([ctx.audioWorklet.addModule(moduleURL),ctx.resume()]);
      if(this.closed)return;
      this.limit=Math.round(16000*q.seconds);
      if(clip.length!==this.limit||clip.numberOfChannels!==1||this.limit>4800000||44+2*this.limit>10000000)throw Error();
      const src=this.source=ctx.createBufferSource();
      src.buffer=clip;
      const node=this.node=new AudioWorkletNode(ctx,'pcm-writer',{outputChannelCount:[1],processorOptions:{frames:this.limit}});
      node.onprocessorerror=()=>this.error();
      node.port.onmessage=e=>{
        if(this.closed)return;
        this.blocks.push(e.data);this.frames+=e.data.length;
        if(this.frames>this.limit){this.error();return}
        this.progress(this.frames,this.limit);
        if(this.frames===this.limit)this.stop('complete');
      };
      ctx.onstatechange=()=>{if(ctx.state!=='running'&&!this.closed)this.stop('interrupted')};
      src.connect(node).connect(ctx.destination);
      src.start();
      this.timer=setTimeout(()=>this.stop('interrupted'),clip.duration*1000+2500);
    }catch{this.error()}
  }
  release(){
    this.closed=true;clearTimeout(this.timer);
    if(this.node){this.node.port.onmessage=null;this.node.port.close();this.node.disconnect()}
    if(this.source){try{this.source.stop()}catch{}this.source.disconnect()}
    if(this.ctx){this.ctx.onstatechange=null;this.ctx.close().catch(()=>{})}
  }
  error(){
    if(this.closed)return;
    this.release();this.fail();
  }
  stop(reason){
    if(this.closed)return;
    this.release();
    if(!this.frames){this.fail();return}
    this.done(wavFile(this.blocks,this.frames),this.frames,reason);
  }
}
