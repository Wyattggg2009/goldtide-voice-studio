import { PocketTTS, chunksToWavBlob } from 'pocket-tts-js';
const $ = id => document.getElementById(id);
let engine, voice, reference, result, rate, recorder, stream, tick, busy=false, recording=false, refURL, outURL, cancelled=false;
const stages={};let activeStage=null;
const style=document.createElement('style');
style.textContent='.stage-box{margin:14px 0 4px;padding:12px;background:#101722;border:1px solid #354358;border-radius:12px}.stage-head{display:flex;justify-content:space-between;gap:8px;font-weight:700;font-size:13px}.stage-box small{display:block;overflow-wrap:anywhere}.stage-box progress{display:block;margin:8px 0;height:10px;width:100%;accent-color:#f6c66d}.stage-box[data-state=done] progress{accent-color:#75d4a1}.stage-box[data-state=error] progress{accent-color:#ff9191}.stage-box[data-state=error] .stage-detail{color:#ff9191}.stage-box[data-state=done] .stage-detail{color:#75d4a1}.stage-clock{font-variant-numeric:tabular-nums;color:#b6c0d0}';
document.head.append(style);
function addStage(key,anchor,title){
 const el=document.createElement('div');el.className='stage-box';el.dataset.state='idle';
 const head=document.createElement('div');head.className='stage-head';
 const name=document.createElement('span');name.textContent=title;
 const clock=document.createElement('span');clock.className='stage-clock';clock.textContent='Ready';
 head.append(name,clock);
 const bar=document.createElement('progress');bar.max=100;bar.value=0;bar.setAttribute('aria-label',title);
 const detail=document.createElement('small');detail.className='stage-detail';detail.setAttribute('role','status');detail.textContent='Not started';
 el.append(head,bar,detail);anchor.after(el);stages[key]={el,clock,bar,detail,start:0};
}
addStage('record',$('record').parentElement,'Recording');
addStage('source',$('refmp3').parentElement,'Recording export');
addStage('model',$('load').parentElement,'AI model loading');
addStage('clone',stages.model.el,'Voice profile');
addStage('speech',$('generate').parentElement,'Speech generation');
addStage('export',$('mp3').parentElement,'Audio export');
$('progress').style.display='none';
function stage(key,state,msg,pct=null){
 const x=stages[key];if(!x)return;
 if(state==='running'&&x.el.dataset.state!=='running')x.start=Date.now();
 x.el.dataset.state=state;x.detail.textContent=msg;
 if(state==='done')x.bar.value=100;
 else if(state==='idle')x.bar.value=0;
 else if(state==='error'||state==='stopped'){if(!x.bar.hasAttribute('value'))x.bar.value=0;}
 else if(pct===null)x.bar.removeAttribute('value');
 else x.bar.value=Math.max(0,Math.min(100,pct));
 updateClock(x);
}
function updateClock(x){const state=x.el.dataset.state;if(state==='idle'){x.clock.textContent='Ready';return;}if(state!=='running'&&state!=='done'&&state!=='error'&&state!=='stopped')return;
 const t=Math.max(0,Math.floor((Date.now()-x.start)/1000));const elapsed=x.start?String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0'):'00:00';
 const label=state==='running'?(x.bar.hasAttribute('value')?Math.round(x.bar.value)+'%':'Working…'):state==='done'?'Complete':state==='error'?'Failed':'Stopped';
 x.clock.textContent=label+' · '+elapsed;
}
setInterval(()=>Object.values(stages).filter(x=>x.el.dataset.state==='running').forEach(updateClock),1000);
const status = msg => {$('status').textContent=msg;if(activeStage)stages[activeStage].detail.textContent=msg;};
const check = () => {
  const allowed=$('consent').checked;
  $('record').disabled=busy||recording; $('stop').disabled=!recording;
  $('file').disabled=busy||recording; $('clear').disabled=busy||recording;
  $('load').disabled=busy||recording||!allowed||!!engine;
  $('clone').disabled=busy||recording||!allowed||!engine||!reference;
  $('generate').disabled=busy||recording||!allowed||!voice||!$('text').value.trim();
  $('refmp3').disabled=busy||recording||!reference; $('refwav').disabled=$('refmp3').disabled;
  $('mp3').disabled=busy||!result; $('wav').disabled=$('mp3').disabled;
  $('consent').disabled=busy||recording;
};
async function task(fn,key=null){if(busy)return;busy=true;activeStage=key;if(key)stage(key,'running','Starting…');check();try{await fn();if(key&&stages[key].el.dataset.state==='running')stage(key,'done',stages[key].detail.textContent);}catch(e){const msg='Error: '+(e?.message||e);status(msg);if(key)stage(key,'error',msg);else if(stages.record.el.dataset.state==='running')stage('record','error',msg);}finally{activeStage=null;busy=false;check();}}
const stageTask=(key,fn)=>task(fn,key);
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);}
function setReference(blob){reference=blob;voice=null;stage('clone','idle','Create a new profile for this recording.');stage('source','idle','Ready to export recording.');if(refURL)URL.revokeObjectURL(refURL);refURL=URL.createObjectURL(blob);$('reference').src=refURL;$('reference').hidden=false;status('Recording ready. Load the model, then create your voice profile.');check();}
async function decode(blob){const ctx=new AudioContext();try{const b=await ctx.decodeAudioData(await blob.arrayBuffer());const data=new Float32Array(b.length);for(let c=0;c<b.numberOfChannels;c++){const s=b.getChannelData(c);for(let i=0;i<s.length;i++)data[i]+=s[i]/b.numberOfChannels;}return {data,rate:b.sampleRate};}finally{await ctx.close();}}
function resample(input,from,to){if(from===to)return input;const output=new Float32Array(Math.round(input.length*to/from));for(let i=0;i<output.length;i++){const pos=i*from/to,j=Math.floor(pos),f=pos-j;output[i]=(input[j]||0)*(1-f)+(input[Math.min(j+1,input.length-1)]||0)*f;}return output;}
async function mp3Blob(chunks,sampleRate){const {Mp3Encoder}=await import('https://cdn.jsdelivr.net/npm/@breezystack/lamejs@1.2.7/dist/lamejs.js');const total=chunks.reduce((n,c)=>n+c.length,0);const flat=new Float32Array(total);let at=0;for(const c of chunks){flat.set(c,at);at+=c.length;}const data=resample(flat,sampleRate,44100);const enc=new Mp3Encoder(1,44100,128),parts=[];for(let p=0;p<data.length;p+=1152){const part=data.subarray(p,p+1152);const pcm=new Int16Array(part.length);for(let i=0;i<part.length;i++){let v=Math.max(-1,Math.min(1,part[i]));pcm[i]=v<0?v*32768:v*32767;}const b=enc.encodeBuffer(pcm);if(b.length)parts.push(new Uint8Array(b));if(p% (1152*32)===0){if(activeStage)stage(activeStage,'running','Encoding MP3…',Math.min(99,(p+part.length)/data.length*100));await new Promise(resolve=>setTimeout(resolve,0));}}const tail=enc.flush();if(tail.length)parts.push(new Uint8Array(tail));return new Blob(parts,{type:'audio/mpeg'});}
$('record').onclick=()=>task(async()=>{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Microphone recording needs a supported browser and HTTPS. You can upload audio instead.');stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});try{recorder=new MediaRecorder(stream);}catch(e){stream.getTracks().forEach(t=>t.stop());throw e;}stage('record','running','Recording microphone audio',0);const pieces=[];recorder.ondataavailable=e=>{if(e.data.size)pieces.push(e.data);};recorder.onstop=()=>{clearInterval(tick);stream.getTracks().forEach(t=>t.stop());recording=false;if(pieces.length){setReference(new Blob(pieces,{type:recorder.mimeType||'audio/webm'}));stage('record','done','Recording saved in browser memory.');}else{stage('record','error','No audio captured.');status('No audio captured. Try again.');}check();};recorder.onerror=()=>{clearInterval(tick);stream.getTracks().forEach(t=>t.stop());recording=false;stage('record','error','Recording failed.');status('Recording failed.');check();};recorder.start();recording=true;const start=Date.now();$('timer').textContent='00:00';tick=setInterval(()=>{const s=Math.floor((Date.now()-start)/1000);stage('record','running',s+' / 30 seconds recorded',s/30*100);$('timer').textContent=`00:${String(s).padStart(2,'0')}`;if(s>=30&&recorder.state==='recording')recorder.stop();},200);status('Recording… maximum 30 seconds.');});
$('stop').onclick=()=>{if(recorder?.state==='recording')recorder.stop();};
$('file').onchange=()=>{const f=$('file').files[0];if(f){if(f.size>30*1024*1024){status('Choose an audio file smaller than 30 MB.');return;}setReference(f);}};
$('clear').onclick=()=>{reference=null;voice=null;for(const key of ['record','source','model','clone'])stage(key,'idle','Not started');$('file').value='';$('reference').removeAttribute('src');$('reference').load();$('reference').hidden=true;if(refURL)URL.revokeObjectURL(refURL);refURL=null;if(engine){engine.destroy();engine=null;}status('Voice cleared from this session. Reload the model for a new voice.');check();};
$('consent').onchange=()=>{if(!$('consent').checked){voice=null;if(engine){engine.destroy();engine=null;}status('Permission is required before cloning.');}check();};
$('load').onclick=()=>stageTask('model',async()=>{if(!$('consent').checked)return;const root=new URL(import.meta.env.BASE_URL,document.baseURI);const e=new PocketTTS({language:'english_2026-04',quantized:true,voiceCloning:true,modelBaseUrl:new URL('models/onnx',root).href,ortBaseUrl:new URL('ort/',root).href,cacheName:'goldtide-voice-v1-1'});$('progress').hidden=false;try{await e.load(p=>{const percent=p.total&&Number.isFinite(p.loaded)?Math.min(100,Math.round(p.loaded/p.total*100)):null;stage('model','running',p.label||'Loading model file',percent);status(`Loading ${p.label||'AI model'}${percent===null?'':` — ${percent}%`}`);if(percent===null)$('progress').removeAttribute('value');else{$('progress').max=100;$('progress').value=percent;}});engine=e;status('AI engine loaded. Create a voice profile.');}catch(err){e.destroy();throw Error('Local AI engine could not load: '+(err?.message||err)+'. Check the connection and reload the latest website.');}finally{$('progress').hidden=true;}});
$('clone').onclick=()=>stageTask('clone',async()=>{if(!$('consent').checked)return;voice=null;status('Creating voice profile…');const {data,rate}=await decode(reference);if(data.length/rate<3)throw Error('Record at least 3 seconds; 5–20 is recommended.');const sample=data.subarray(0,Math.min(data.length,Math.floor(rate*20)));voice=await engine.cloneVoice(sample,{inputSampleRate:rate});status('Voice profile ready. Type text and generate speech.');});
$('text').oninput=()=>{$('count').textContent=`${$('text').value.length} / 2,000 characters`;check();};
$('generate').onclick=()=>stageTask('speech',async()=>{if(!$('consent').checked||!voice)return;cancelled=false;result=null;$('output').pause();$('output').hidden=true;if(outURL)URL.revokeObjectURL(outURL);outURL=null;$('cancel').disabled=false;const chunks=[];try{status('Generating AI speech…');const metrics=await engine.generate($('text').value.trim(),{voice,onChunk:audio=>{chunks.push(new Float32Array(audio));status(`Generating… ${(chunks.reduce((a,c)=>a+c.length,0)/engine.sampleRate).toFixed(1)} seconds of audio`);}});if(cancelled){status('Generation stopped.');stage('speech','stopped','Generation stopped.');return;}if(!chunks.length)throw Error('No speech was generated.');result=chunks;rate=engine.sampleRate;outURL=URL.createObjectURL(chunksToWavBlob(chunks,rate));$('output').src=outURL;$('output').hidden=false;status(`Generated ${Number(metrics.audioDuration||chunks.reduce((a,c)=>a+c.length,0)/rate).toFixed(1)} seconds. Ready to export.`);}catch(e){if(cancelled){status('Generation stopped.');stage('speech','stopped','Generation stopped.');}else throw e;}finally{$('cancel').disabled=true;}});
$('cancel').onclick=async()=>{cancelled=true;$('cancel').disabled=true;try{await engine.stop();}catch(e){status('Stop request failed: '+e.message);}};
$('refmp3').onclick=()=>stageTask('source',async()=>{const d=await decode(reference);download(await mp3Blob([d.data],d.rate),'voice-recording.mp3');status('Original MP3 prepared.');});
$('refwav').onclick=()=>stageTask('source',async()=>{const d=await decode(reference);download(chunksToWavBlob([d.data],d.rate),'voice-recording.wav');status('Original WAV prepared.');});
$('mp3').onclick=()=>stageTask('export',async()=>{download(await mp3Blob(result,rate),'ai-generated-voice.mp3');status('AI-generated MP3 prepared.');});
$('wav').onclick=()=>stageTask('export',async()=>{status('Preparing WAV…');await new Promise(resolve=>setTimeout(resolve,0));download(chunksToWavBlob(result,rate),'ai-generated-voice.wav');status('AI-generated WAV prepared.');});
check();
