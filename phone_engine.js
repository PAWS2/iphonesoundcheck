/* Sound Check phone engine: the same analysis as the Mac app, done in the browser from the device microphone. No server, no mixer, no internet. */
(function(){
const N=8192;let RATE=48000;const freqs=new Float64Array(N/2+1);
function setRate(r){RATE=r;for(let i=0;i<=N/2;i++)freqs[i]=i*RATE/N}setRate(48000);
let buf=new Float64Array(N),on=false,pcmT=0;
const log2=Math.log2,GRID=Array.from({length:400},(_,i)=>20*Math.pow(1000,i/399));
const r1=a=>Array.from(a,x=>Math.round(x*10)/10);
const median=a=>{const s=Array.from(a).sort((x,y)=>x-y),n=s.length;return n%2?s[(n-1)/2]:(s[n/2-1]+s[n/2])/2};
const interp=(x,xs,ys)=>{if(x<=xs[0])return ys[0];for(let i=1;i<xs.length;i++)if(x<=xs[i]){const t=(x-xs[i-1])/(xs[i]-xs[i-1]);return ys[i-1]+t*(ys[i]-ys[i-1])}return ys[ys.length-1]};
/* ---- FFT ---- */
const hann=new Float64Array(N),rev=new Uint16Array(N),cosT=new Float64Array(N/2),sinT=new Float64Array(N/2);
for(let i=0;i<N;i++){hann[i]=.5-.5*Math.cos(2*Math.PI*i/(N-1));let r=0,x=i;for(let b=0;b<13;b++){r=(r<<1)|(x&1);x>>=1}rev[i]=r}
for(let k=0;k<N/2;k++){cosT[k]=Math.cos(2*Math.PI*k/N);sinT[k]=-Math.sin(2*Math.PI*k/N)}
const re=new Float64Array(N),im=new Float64Array(N);
function spectrumDb(x){for(let i=0;i<N;i++){re[rev[i]]=x[i]*hann[i];im[rev[i]]=0}
 for(let len=2;len<=N;len<<=1){const half=len>>1,step=N/len;for(let i=0;i<N;i+=len)for(let j=0;j<half;j++){const k=j*step,wr=cosT[k],wi=sinT[k],a=i+j,b=a+half,xr=re[b]*wr-im[b]*wi,xi=re[b]*wi+im[b]*wr;re[b]=re[a]-xr;im[b]=im[a]-xi;re[a]+=xr;im[a]+=xi}}
 const db=new Float64Array(N/2+1);for(let i=0;i<=N/2;i++)db[i]=20*Math.log10(Math.hypot(re[i],im[i])/(N/4)+1e-9);return db}
/* ---- graph grid (keeps narrow peaks) ---- */
function toGrid(arr){const df=RATE/N,out=new Array(400);const edge=[];for(let i=0;i<399;i++)edge.push(Math.sqrt(GRID[i]*GRID[i+1]));const half=Math.sqrt(GRID[1]/GRID[0]);
 const lo=[GRID[0]/half,...edge].map(f=>Math.ceil(f/df-1e-9)),hi=[...edge,GRID[399]*half].map(f=>Math.ceil(f/df-1e-9));
 for(let i=0;i<400;i++){const p=GRID[i]/df,j=Math.min(N/2-1,Math.floor(p));out[i]=arr[j]+(arr[j+1]-arr[j])*(p-j);for(let k=lo[i];k<hi[i]&&k<=N/2;k++)if(arr[k]>out[i])out[i]=arr[k]}return out}
/* ---- analysis ---- */
let RING_DB=22;const RING_HITS=6;let track={},avg=null,cache=[0,null];
function analyse(){const now=Date.now();if(now-cache[0]>=200||!avg){cache=[now,_analyse()]}return cache[1]}
function _analyse(){const db=spectrumDb(buf);avg=avg?avg.map((v,i)=>.92*v+.08*db[i]):Array.from(db);
 const nw={},top=Math.floor(12000*N/RATE);
 for(let i=12;i<top;i++){if(db[i]<-55||db[i]<db[i-1]||db[i]<=db[i+1])continue;
  const around=[];for(let k=i-12;k<i-3;k++)around.push(db[k]);for(let k=i+4;k<i+13;k++)around.push(db[k]);
  if(db[i]-median(around)<RING_DB)continue;
  if(2*i+2<db.length){let m=-1e9;for(let k=2*i-2;k<=2*i+2;k++)m=Math.max(m,db[k]);if(m>db[i]-20)continue}
  let old=0;for(let k=i-1;k<=i+1;k++)if(track[k]){old=track[k];break}
  nw[i]=old+1}
 track=nw;const ring=Object.keys(track).filter(i=>track[i]>=RING_HITS).map(i=>({f:Math.round(freqs[i]),db:Math.round(db[i]),g:-6,q:8})).sort((a,b)=>b.db-a.db).slice(0,3);
 return [db,ring]}
/* ---- ring log ---- */
let ringlog={},session=Date.now();
function logRing(ring){const now=Date.now();for(const r of ring){const k=Math.round(6*log2(r.f/20));const e=ringlog[k]||(ringlog[k]={f:r.f,n:0,db:-200,first:now});e.n++;e.db=Math.max(e.db,r.db);e.f=r.f}}
const ringList=()=>Object.values(ringlog).sort((a,b)=>a.first-b.first).slice(0,12).map(e=>({f:e.f,db:e.db,secs:Math.round(e.n*.2*10)/10,t:Math.round((e.first-session)/100)/10}));
/* ---- problems found ---- */
let issues={},ist={t0:null,last:0,dt:.2,hits:{},seen:new Set(),rms:[]};
function flag(key,title,detail,worst,need){need=need||1;ist.hits[key]=(ist.hits[key]||0)+1;ist.seen.add(key);if(ist.hits[key]<need)return;const now=Date.now();
 const e=issues[key]||(issues[key]={title,detail,first:now,secs:0,worst:worst==null?null:worst,last:now});e.secs+=ist.dt;e.last=now;e.detail=detail;if(worst!=null)e.worst=e.worst==null?worst:Math.max(e.worst,worst)}
function band(a,lo,hi){let s=0,n=0;for(let i=0;i<a.length;i++)if(freqs[i]>=lo&&freqs[i]<hi){s+=Math.pow(10,a[i]/10);n++}return 10*Math.log10((n?s/n:0)+1e-12)}
function scan(db){if(!on)return;const now=Date.now()/1000;if(ist.t0==null)ist.t0=now;ist.dt=ist.last?Math.min(Math.max(now-ist.last,.05),1):.2;ist.last=now;ist.seen=new Set();
 let peak=0,sq=0;for(let i=0;i<N;i++){const v=Math.abs(buf[i]);if(v>peak)peak=v;sq+=buf[i]*buf[i]}const rms=Math.sqrt(sq/N),pdb=20*Math.log10(peak+1e-9),rdb=20*Math.log10(rms+1e-9);
 ist.rms.push([now,rdb]);ist.rms=ist.rms.filter(x=>now-x[0]<8);const w=ist.rms;
 if(peak>=.89)flag('clip','Clipping (distorted)','The signal hit '+pdb.toFixed(1)+' dBFS. Turn the gain down or move the microphone back.',pdb);
 let dmax=0;for(let i=1;i<N;i++){const d=Math.abs(buf[i]-buf[i-1]);if(d>dmax)dmax=d}
 if(dmax>.4&&rms<.1&&peak<.89)flag('crackle','Crackle or pops','Sudden clicks while the level is low. Often a loose or damaged cable, plug or microphone.',null,2);
 if(w[w.length-1][0]-w[0][0]>=6){const top=Math.max(...w.map(x=>x[1]));
  if(top<-75)flag('dead','No signal','Silent. Check the microphone is plugged in, switched on, not muted and that the right input is chosen.');
  else if(top<-50)flag('quiet','Very quiet signal','The loudest it got was '+top.toFixed(0)+' dBFS. Move the microphone closer or raise the gain.',-top)}
 const ok=rdb>-70,h=freqs[1]-freqs[0];let humming=false;
 for(const f0 of[50,60]){let n=0;for(const k of[1,2,3,4]){const i=Math.round(k*f0/h),a=Math.max(db[i-1],db[i],db[i+1]),ar=[];for(let j=i-12;j<i-4;j++)ar.push(db[j]);for(let j=i+5;j<i+13;j++)ar.push(db[j]);if(a>-70&&a-median(ar)>=15)n++}
  if(n>=3){humming=true;flag('hum','Mains hum','Steady buzz at '+f0+' Hz and its harmonics. Usually a ground loop or a bad or unbalanced cable. Try another cable or socket, or a DI box.',null,15)}}
 if(avg&&ok){const mid=band(avg,1000,4000);
  if(mid>-70&&band(avg,8000,16000)-mid>-12)flag('hiss','Hiss / noisy microphone','A lot of energy at high frequencies, like hiss. A noisy or cheap microphone, a high gain setting or a bad cable.',null,25);
  const low=band(avg,20,60);if(!humming&&low>-65&&low>band(avg,200,2000)+3)flag('rumble','Low rumble','More energy below 60 Hz than in the middle. Handling noise, wind or stage vibration. Switch on the low cut (80 to 100 Hz).',null,15)}
 for(const k of Object.keys(ist.hits))if(!ist.seen.has(k))ist.hits[k]=0}
const issueList=()=>{const t0=ist.t0||Date.now()/1000,now=Date.now();return Object.values(issues).sort((a,b)=>a.first-b.first).map(e=>({title:e.title,detail:e.detail,t:Math.round((e.first/1000-t0)*10)/10,secs:Math.round(e.secs*10)/10,now:now-e.last<3000,worst:e.worst==null?null:Math.round(e.worst*10)/10}))};
/* ---- tone advice ---- */
const TARGETS=__TARGETS__,HPF=__HPF__;
const TOO_MUCH=[[60,'sub-bass rumble'],[120,'boom'],[250,'boominess'],[500,'mud'],[1000,'boxiness'],[2000,'a nasal honk'],[4000,'harshness'],[8000,'edge and sibilance'],[1e9,'fizz']];
const TOO_LITTLE=[[120,'thin, without weight'],[250,'cold, without warmth'],[500,'lacking body'],[1000,'hollow'],[2000,'unclear'],[4000,'lacking presence'],[8000,'dull, without air'],[1e9,'dull']];
const zone=(t,f)=>t.find(x=>f<x[0])[1];
function thirdOctave(a){const out=[];for(let k=-14;k<=12;k++){const c=1000*Math.pow(2,k/3),lo=c/Math.pow(2,1/6),hi=c*Math.pow(2,1/6);let s=0,n=0;
 for(let i=0;i<a.length;i++)if(freqs[i]>=lo&&freqs[i]<hi){s+=Math.pow(10,a[i]/10);n++}
 if(!n){let b=0;for(let i=1;i<a.length;i++)if(Math.abs(freqs[i]-c)<Math.abs(freqs[b]-c))b=i;s=Math.pow(10,a[b]/10);n=1}
 out.push({f:Math.round(c),db:Math.round(10*Math.log10(s/n)*10)/10})}return out}
function targetCurve(name,a){const pts=TARGETS[name]||TARGETS.vocal,fx=pts.map(p=>Math.log(p[0])),fy=pts.map(p=>p[1]);
 const sh=GRID.map(f=>interp(Math.log(f),fx,fy)-3*log2(f/1000)),d=[];GRID.forEach((f,i)=>{if(f>=100&&f<=10000)d.push(a[i]-sh[i])});const off=median(d);return sh.map(v=>v+off)}
function advise(name){if(!on||!avg)throw new Error('Start listening first, then play or speak for 10 seconds.');
 const pts=TARGETS[name]||TARGETS.vocal,fx=pts.map(p=>Math.log(p[0])),fy=pts.map(p=>p[1]);
 const cs=Array.from({length:41},(_,i)=>100*Math.pow(2,i/6)),pw=avg.map(v=>Math.pow(10,v/10));
 const lv=cs.map(c=>{let s=0,n=0;for(let i=0;i<pw.length;i++)if(freqs[i]>=c/1.12&&freqs[i]<c*1.12){s+=pw[i];n++}return 10*Math.log10(s/Math.max(n,1)+1e-12)});
 if(Math.max(...lv)<-75)throw new Error('The signal is too quiet to judge.');
 let ex=cs.map((c,i)=>lv[i]+3*log2(c/1000)-interp(Math.log(c),fx,fy));const md=median(ex);ex=ex.map(v=>v-md);
 const out=[],e1=[...ex];
 for(let k=0;k<3;k++){const i=e1.indexOf(Math.max(...e1));if(e1[i]<3)break;const f=Math.round(cs[i]),g=-Math.round(Math.min(6,e1[i]*.6)*10)/10;
  out.push({f,g,q:2,kind:'cut',why:'About '+Math.round(e1[i])+' dB more energy than expected around '+f+' Hz. That usually sounds like '+zone(TOO_MUCH,f)+'.'});
  for(let j=Math.max(0,i-5);j<Math.min(41,i+6);j++)e1[j]=0}
 const lack=ex.map((v,i)=>(cs[i]<120||cs[i]>8000)?0:-v);
 for(let k=0;k<2;k++){const i=lack.indexOf(Math.max(...lack));if(lack[i]<4)break;const f=Math.round(cs[i]),g=Math.round(Math.min(4,lack[i]*.4)*10)/10;
  out.push({f,g,q:1.5,kind:'boost',why:'About '+Math.round(lack[i])+' dB less energy than expected around '+f+' Hz. The sound may feel '+zone(TOO_LITTLE,f)+'.'});
  for(let j=Math.max(0,i-5);j<Math.min(41,i+6);j++)lack[j]=0}
 const hp=HPF[name];if(hp){let lo=0,mid=0;for(let i=0;i<pw.length;i++){if(freqs[i]>=25&&freqs[i]<hp*.7)lo+=pw[i];if(freqs[i]>=250&&freqs[i]<1000)mid+=pw[i]}
  const ratio=10*Math.log10(lo/Math.max(mid,1e-12)+1e-12);
  if(ratio>-25)out.push({f:hp,g:0,q:.7,kind:'hpf',why:'There is a lot of energy below '+hp+' Hz ('+Math.round(ratio)+' dB compared with the mids). That is usually rumble or handling noise.'})}
 return out}
/* ---- the "server" the page talks to ---- */
const NO=()=>{throw new Error('This phone version has no mixer, so this is only in the Mac app.')};
const roomIdle={state:'idle',left:0,result:null,error:null,cancel:false};
function live(d){const [db,ring]=analyse();logRing(ring);try{scan(db)}catch(e){}
 const m=Array(16).fill(null);if(on){let sq=0;for(let i=N-4800;i<N;i++)sq+=buf[i]*buf[i];m[0]=Math.round(20*Math.log10(Math.sqrt(sq/4800)+1e-6)*10)/10}
 const out={ok:true,mic:true,micon:on,room:roomIdle,meters:m,ringlog:ringList(),issues:issueList(),eq:GRID.map(()=>0),eqon:false,bands:[],avg:[],target:[],bars:[]};
 if(avg&&on){const a=toGrid(avg);out.avg=r1(a);out.target=r1(targetCurve(TARGETS[d.target]?d.target:'vocal',a));out.bars=thirdOctave(avg)}return out}
const ROUTES={
 devices:()=>({devices:[]}),outdevs:()=>({devices:[]}),select:()=>({}),listen:()=>{throw new Error('Press the microphone button first.')},micmac:NO,
 reset:()=>{avg=null;return{}},
 state:()=>{const [db,ring]=analyse();return{strips:[{id:'ch01',name:'Microphone',fader:.75,on:1,eq:[]}],ring,spectrum:r1(toGrid(db))}},
 live,suggest:d=>({cuts:advise(d.target)}),preview:()=>({curve:GRID.map(()=>0)}),
 ringmode:d=>{RING_DB=d.on?14:22;track={};ringlog={};session=Date.now();return{}},
 issuesclear:()=>{issues={};ist.t0=Date.now()/1000;ist.hits={};return{}},
 micstop:()=>{on=false;return{}},
 pcm:d=>{const bin=atob(d.pcm),n=bin.length>>1;const rate=+d.rate||48000;if(Math.abs(rate-RATE)>1)setRate(rate);
  const now=Date.now(),fresh=!on||now-pcmT>2000;pcmT=now;
  if(fresh){buf=new Float64Array(N);ist.rms=[];ist.hits={};ist.last=0;avg=null;track={}}
  const x=new Float64Array(n);for(let i=0;i<n;i++){let v=bin.charCodeAt(2*i)|(bin.charCodeAt(2*i+1)<<8);if(v&32768)v-=65536;x[i]=v/32768}
  if(n>=N)buf.set(x.subarray(n-N));else{buf.copyWithin(0,n);buf.set(x,N-n)}on=true;return{}},
 gain:NO,gainset:NO,inspect:NO,noise:NO,roomstart:NO,roomstop:NO,applycuts:NO,undo2:NO,save:NO,saved:()=>({names:[]}),view:NO,compare:NO,applysaved:NO,export:NO};
const realFetch=window.fetch?window.fetch.bind(window):null;
window.fetch=function(url,opts){const u=String(url);if(u.indexOf('/api/')<0)return realFetch(url,opts);
 const name=u.replace(/^.*\/api\//,'');let body={};try{body=opts&&opts.body?JSON.parse(opts.body):{}}catch(e){}
 let out;try{out=ROUTES[name]?ROUTES[name](body):{}}catch(e){out={error:e.message}}
 return Promise.resolve({ok:true,json:()=>Promise.resolve(out)})};
window.SC_PHONE=true;
})();
