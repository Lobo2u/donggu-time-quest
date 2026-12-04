const $=id=>document.getElementById(id);
const spots={
 daedong:['대동하늘공원','DAEDONG SKY PARK',36.3251,127.4490,'#7779be','#ffb681'],
 soje:['소제동 철도관사','SOJE RAILWAY VILLAGE',36.3355,127.4394,'#6d8e9e','#f1c27d'],
 station:['대전역','DAEJEON STATION',36.3327,127.4347,'#575f9d','#f5b781'],
 central:['중앙시장','JUNGANG MARKET',36.3287,127.4328,'#98629b','#ffac77'],
 indong:['인동 만세로광장','INDONG MANSE SQUARE',36.3198,127.4354,'#687fb1','#efd39b']
};
const valid=Object.keys(spots);const params=new URLSearchParams(location.search);
if(valid.includes(params.get('spot'))) $('place').value=params.get('spot');
const art=$('art'), out=art.getContext('2d');
const small=Object.assign(document.createElement('canvas'),{width:200,height:160}),g=small.getContext('2d');
const W=200,H=160, rock='#222942', edge='#172135';
let currentPose=null, sample=false, isBusy=false, generation=0, model, weatherRun=0, abortWeather, actual=null, studioSprite=null;
const rpt=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))};
function line(x,y,X,Y,w,c){let l=Math.max(1,Math.ceil(Math.hypot(X-x,Y-y)));for(let i=0;i<=l;i++)rpt(x+(X-x)*i/l-w/2,y+(Y-y)*i/l-w/2,w,w,c)}
function tri(x,y,a,b,c,d,fill){g.fillStyle=fill;g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.lineTo(c,d);g.fill()}
function roof(x,y,w,col){for(let j=0;j<10;j++)rpt(x+10-j,y+j,w-20+j*2,1,col);rpt(x-2,y+10,w+4,2,edge)}
function cloud(x,y,c){rpt(x,y+4,24,4,c);rpt(x+5,y+1,14,4,c);rpt(x+9,y-2,6,4,c)}
function building(x,y,w,h,color,dark){rpt(x,y,w,h,color);rpt(x+w-3,y,3,h,dark);for(let i=5;i<w-5;i+=9)for(let j=6;j<h-4;j+=8)rpt(x+i,y+j,4,3,(i+j)%3===0?'#ffd889':dark)}
function windmill(x,y){rpt(x-5,y+3,10,31,'#dfc092');rpt(x+2,y+4,3,30,'#a87d75');rpt(x-2,y+23,5,11,edge);roof(x-7,y-6,14,'#974f64');for(let i=0;i<4;i++){let a=.7+i*Math.PI/2;line(x,y+4,x+Math.cos(a)*16,y+4+Math.sin(a)*16,2,'#fce2a3');line(x+Math.cos(a)*10,y+4+Math.sin(a)*10,x+Math.cos(a)*17,y+4+Math.sin(a)*17,4,'#f5d291')}rpt(x-2,y+2,4,4,'#fff4d1')}
function scene(key,weather,night){
 const [, , , , sky,warm]=spots[key];const grad=g.createLinearGradient(0,0,0,105);grad.addColorStop(0,night?'#1c2a57':weather==='rain'?'#52697d':weather==='cloud'?'#788694':weather==='snow'?'#779bc2':sky);grad.addColorStop(1,night?'#645382':weather==='rain'?'#a4b5c2':weather==='cloud'?'#d6c5af':weather==='snow'?'#d7ddeb':warm);g.fillStyle=grad;g.fillRect(0,0,W,H);
 if(night||weather==='clear'||!weather){const c=night?'#ffeabc':'#ffdc91';rpt(148,24,17,17,c);rpt(152,20,9,25,c);rpt(145,28,23,9,c);}
 if(night){for(let i=0;i<18;i++)rpt(10+i*43%184,12+i*19%45,i%6?1:2,1,'#fae6be')}
 if(weather==='cloud'||weather==='rain'||weather==='snow'){for(let i=0;i<6;i++)cloud(5+i*37%170,15+i*9%33,night?'#8791a7':'#e0d8d6')}
 tri(-12,110,55,55,141,110,'#5d617b');tri(54,111,137,59,217,111,'#626a83');tri(-42,115,14,77,79,116,'#4a566b');
 for(let i=0;i<31;i++){const x=i*7-2,h=7+(i*13%25);building(x,106-h,6+i%6,h, i%2?'#4d546b':'#636178','#40475e')}
 rpt(0,107,200,53,key==='daedong'?'#4b655d':'#636075');rpt(0,125,200,35,'#333a55');rpt(0,125,200,2,'#9b827d');
 if(key==='daedong'){for(let i=0;i<28;i++){let x=i*19%197,y=108+i*13%18;rpt(x,y,3+i%6,1,'#aec38e')}windmill(153,76);for(let i=0;i<14;i++){rpt(6+i*15,112,2,12,'#b08873');rpt(i*15,114,15,2,'#d4a78a')}}
 if(key==='station'){rpt(11,76,178,39,'#d4b89e');rpt(13,73,174,3,'#f9e0b0');rpt(20,83,161,22,'#748b9c');for(let i=0;i<19;i++)rpt(21+i*8,83,1,22,'#d0d5c7');rpt(77,70,46,46,'#4d6f86');rpt(86,74,28,12,'#213950');rpt(90,79,20,2,'#e7cd93');line(0,145,76,117,2,'#cfad8d');line(198,145,124,117,2,'#cfad8d')}
 if(key==='soje'){for(let i=0;i<4;i++){let x=3+i*52,y=79+i%2*6;rpt(x,y+9,42,28,'#b47360');roof(x-1,y,44,'#4e4a61');rpt(x+5,y+16,12,10,'#ffd892');rpt(x+25,y+14,9,23,'#5c4650');for(let j=11;j<39;j+=4)rpt(x+j,y+10,1,25,'#693f4a')}}
 if(key==='central'){for(let i=0;i<7;i++){let x=4+i*28,y=77+i%2*5;rpt(x,y+7,25,34,'#805869');rpt(x+1,y+16,23,11,'#e4b66d');for(let j=0;j<6;j++)rpt(x+4*j,y+9,4,6,j%2?'#ecbf8d':i%2?'#bd524f':'#668aa4');rpt(x+2,y+28,20,5,'#403247')}}
 if(key==='indong'){rpt(142,104,32,9,'#ac8474');rpt(148,96,20,8,'#c9a086');rpt(155,65,7,32,'#f0dab3');rpt(161,68,15,8,'#f0dab3');rpt(166,70,5,4,'#c65e62');for(let i=0;i<12;i++)rpt(i*19,112+i%2*5,12,1,'#997887')}
 for(let i=0;i<36;i++){let x=(i*37+4)%200,y=129+(i*9)%25;rpt(x,y,2+i%5,1,i%2?'#4b5367':'#615a72')}
 if(weather==='rain'||weather==='snow'){for(let i=0;i<62;i++){let x=(i*53+1)%200,y=(i*37+7)%139;rpt(x,y,1,1,weather==='snow'?'#fff4d9':'#ced9ee');if(weather==='rain')rpt(x-1,y+1,1,2,'#b0c6dc')}}
}
const preset={parts:{head:[.48,.20],11:[.39,.36],12:[.57,.36],13:[.29,.27],14:[.68,.42],15:[.23,.13],16:[.74,.31],23:[.42,.62],24:[.54,.62],25:[.39,.81],26:[.61,.78],27:[.37,.98],28:[.67,.91]},label:'한 팔 들기'};
function poseOf(ls,width,height){
 const ok=j=>typeof ls[j]?.x==='number'&&(ls[j].visibility??0)>.34&&ls[j].x>=0&&ls[j].x<=1&&ls[j].y>=0&&ls[j].y<=1;
 if(![0,11,12].every(ok)||!([13,15].every(ok)||[14,16].every(ok)))return null;
 const L=[11,13,15],R=[12,14,16],up=a=>a.every(ok)&&ls[a[2]].y<ls[a[0]].y-.035;
 const both=up(L)&&up(R),one=up(L)||up(R);
 const spread=L.every(ok)&&R.every(ok)&&Math.abs(ls[15].x-ls[16].x)>Math.abs(ls[11].x-ls[12].x)*1.65;
 const use=[0,11,12,13,14,15,16,23,24,25,26,27,28].filter(ok);
 const v=use.map(i=>[ls[i].x*width,ls[i].y*height]);const minx=Math.min(...v.map(p=>p[0])),maxx=Math.max(...v.map(p=>p[0])),miny=Math.min(...v.map(p=>p[1])),maxy=Math.max(...v.map(p=>p[1]));
 const scale=Math.min(1/Math.max(maxx-minx,1),0.86/Math.max(maxy-miny,1));const parts={};
 use.forEach((i,k)=>parts[i===0?'head':i]=[.5+(v[k][0]-(minx+maxx)/2)*scale,.94-(maxy-v[k][1])*scale]);
 return {parts,label:both?'두 팔 들기':one?'한 팔 들기':spread?'팔 벌리기':'사진 속 자세'};
}
function person(pose){
 const a=pose.parts, xy=j=>[70+a[j][0]*59,68+a[j][1]*63], bone=(u,v,w,c)=>{if(a[u]&&a[v])line(...xy(u),...xy(v),w,c)};
 for(const [a,b] of [[23,25],[25,27],[24,26],[26,28]]){bone(a,b,8,edge);bone(a,b,5,'#e5ad69')}
 if(a[23]&&a[24]){bone(11,23,12,edge);bone(12,24,12,edge);const s=xy(11),t=xy(12),u=xy(23),v=xy(24);tri(...s,...t,...u,'#ebc661');tri(...u,...t,...v,'#ebc661')}
 else{bone(11,12,13,edge);bone(11,12,9,'#ebc661')}
 for(const [a,b] of [[11,13],[13,15],[12,14],[14,16]]){bone(a,b,7,edge);bone(a,b,4,b===15||b===16?'#ffcea0':'#f4c96b')}
 if(a.head){const [x,y]=xy('head');rpt(x-7,y-6,14,14,edge);rpt(x-5,y-5,10,10,'#f9c794');rpt(x-5,y-5,10,4,'#584252');rpt(x+2,y,1,1,edge);rpt(x-3,y,1,1,edge)}
 for(const k of [27,28])if(a[k]){const [x,y]=xy(k);rpt(x-4,y,9,3,edge);rpt(x-3,y,8,1,'#fff0b7')}
}
const ko={clear:'맑음',cloud:'흐림',rain:'비',snow:'눈',night:'밤'};
function draw(){
 const key=$('place').value, sel=$('weather').value, w=sel==='auto'?actual?.kind:sel, night=sel==='auto'?actual?.night:sel==='night';
 scene(key,w,night);
 if(studioSprite){const old=g.imageSmoothingEnabled;g.imageSmoothingEnabled=false;g.drawImage(studioSprite,40,21,120,120);g.imageSmoothingEnabled=old;}
 else if(currentPose)person(currentPose);
 rpt(0,0,200,3,'#fff0bd');rpt(0,0,3,160,'#fff0bd');rpt(197,0,3,160,'#fff0bd');rpt(0,141,200,19,'#fff0bd');
 rpt(7,7,89,10,'#20304d');rpt(174,7,19,16,'#ffc982');rpt(177,10,13,1,'#a95f67');rpt(177,13,13,1,'#a95f67');rpt(179,16,9,1,'#a95f67');
 out.imageSmoothingEnabled=false;
 out.drawImage(small,0,0,200,141,0,0,128,90);
 const label=sel!=='auto'?ko[w]+' · 선택':w?ko[w]+(night?' · 밤':'')+' · 현재 예보':'날씨 미확인';
 const [name]=spots[key];
 out.fillStyle='#fff0bd';out.fillRect(0,90,128,38);
 out.fillStyle='#1f2b46';out.font='bold 11px system-ui,"Apple SD Gothic Neo","Malgun Gothic",sans-serif';out.fillText(name,6,105,116);
 out.font='8px system-ui,"Apple SD Gothic Neo","Malgun Gothic",sans-serif';out.fillText(label,6,117,62);
 out.textAlign='right';out.fillText(currentPose?(sample?'예시 · ':'')+currentPose.label:'포즈 대기',122,117,50);out.textAlign='left';
 $('caption').textContent=name+' · '+label+' · '+(currentPose?(sample?'예시: ':'')+currentPose.label:'사진을 찍으면 포즈가 나타나요');
 $('save').disabled=$('share').disabled=!currentPose;
}
function weatherKind(code){return code===0?'clear':code<=48?'cloud':([71,73,75,77,85,86].includes(code)?'snow':'rain')}
async function weather(){
 const req=++weatherRun;abortWeather?.abort();actual=null;draw();
 if($('weather').value!=='auto'){$('weatherStatus').textContent='직접 고른 날씨를 엽서에 표시해요.';return}
 $('weatherStatus').textContent='선택한 장소의 현재 날씨를 불러오는 중…';
 const [, ,lat,lon]=spots[$('place').value];abortWeather=new AbortController();const ctrl=abortWeather;
 const timeout=setTimeout(()=>ctrl.abort(),6500);
 try{const q=new URL('https://api.open-meteo.com/v1/forecast');q.search=new URLSearchParams({latitude:lat,longitude:lon,current:'weather_code,is_day',timezone:'Asia/Seoul'});
 const res=await fetch(q,{signal:ctrl.signal,referrerPolicy:'no-referrer'});if(!res.ok)throw Error('weather');
 const {current}=await res.json();if(req!==weatherRun)return;if(!Number.isInteger(current?.weather_code)||current.weather_code<0||current.weather_code>99)throw Error('weather');
 actual={kind:weatherKind(current.weather_code),night:current.is_day===0};
 $('weatherStatus').textContent='현재 예보: '+ko[actual.kind]+(actual.night?' · 밤':'')+'. 오래된 사진에는 날씨를 직접 골라 주세요.';draw();
 }catch{if(req===weatherRun){$('weatherStatus').textContent='날씨를 불러오지 못했어요. 직접 고르거나 미확인으로 남길 수 있어요.';draw()}}finally{clearTimeout(timeout)}
}
async function detector(){
 if(!model){model=(async()=>{
  if(!window.tf)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='./model/tf.min.js';script.onload=resolve;script.onerror=reject;document.head.append(script)});
  const tf=window.tf;await tf.setBackend('cpu');await tf.ready();
  return {tf,net:await tf.loadGraphModel('./model/model.json')};
 })().catch(e=>{model=null;throw e})}
 return model;
}
async function infer(src){
 const {tf,net}=await detector(),sz=192,k=sz/Math.max(src.width,src.height),w=Math.max(1,Math.round(src.width*k)),h=Math.max(1,Math.round(src.height*k)),ox=Math.floor((sz-w)/2),oy=Math.floor((sz-h)/2);
 const norm=document.createElement('canvas');norm.width=norm.height=sz;
 const cc=norm.getContext('2d');cc.fillStyle='#000';cc.fillRect(0,0,sz,sz);cc.drawImage(src,ox,oy,w,h);
 const t=tf.tidy(()=>tf.browser.fromPixels(norm,3).expandDims(0));let y;
 try {
   y=await net.executeAsync(t);const values=await (Array.isArray(y)?y[0]:y).data();
   if(values.length!==51)throw Error('pose-shape');
   const arr=[],map=[0,2,5,7,8,11,12,13,14,15,16,23,24,25,26,27,28];
   for(let j=0;j<17;j++){arr[map[j]]={x:(values[j*3+1]*sz-ox)/w,y:(values[j*3]*sz-oy)/h,visibility:values[j*3+2]}}
   return arr;
 }finally{t.dispose();if(y)tf.dispose(y)}
}
async function fileSelected(file){
 if(!file)return;
 const token=++generation;currentPose=null;studioSprite=null;sample=false;draw();isBusy=true;
 $('status').textContent='사진을 분석하는 중이에요. 첫 실행은 모델을 불러오는 데 시간이 걸려요.';
 try{
 if(file.size>35*1024*1024)throw Error('large');
 const url=URL.createObjectURL(file);try{
 const pic=new Image();pic.src=url;await pic.decode();if(!pic.naturalWidth||!pic.naturalHeight)throw Error('decode');
 const ratio=Math.min(1,1024/Math.max(pic.naturalWidth,pic.naturalHeight));const src=document.createElement('canvas');src.width=Math.round(pic.naturalWidth*ratio);src.height=Math.round(pic.naturalHeight*ratio);
 src.getContext('2d').drawImage(pic,0,0,src.width,src.height);if(token!==generation)return;
 const points=await infer(src);
 if(token!==generation)return;
 currentPose=poseOf(points,src.width,src.height);
 $('status').textContent=currentPose?'포즈를 읽었어요. 장소와 날씨를 바꾸고 엽서를 저장할 수 있어요.':'포즈가 잘 보이지 않아요. 머리, 양쪽 어깨, 적어도 한쪽 팔과 손이 보이게 다시 찍어 주세요.';
 draw();
 }finally{URL.revokeObjectURL(url)}
 }catch(e){if(token===generation){$('status').textContent=e.message==='large'?'35MB보다 작은 사진을 골라 주세요.':'사진이나 포즈 모델을 열지 못했어요. JPG·PNG를 선택하거나 Safari에서 다시 열어 보세요.';console.warn('Pixel postcard could not analyze image',e?.name,e?.message)}}
 finally{if(token===generation)isBusy=false}
}
$('shoot').onclick=()=>$('camera').click();$('pick').onclick=()=>$('album').click();
for(const id of ['camera','album'])$(id).onchange=e=>{const f=e.target.files?.[0];e.target.value='';fileSelected(f)};
$('sample').onclick=()=>{++generation;isBusy=false;studioSprite=null;sample=true;currentPose=preset;$('status').textContent='예시 포즈예요. 직접 찍으면 사진 속 자세로 바뀝니다.';draw()};
$('place').onchange=$('weather').onchange=weather;
const filename=()=> '동구ON_픽셀엽서_'+spots[$('place').value][0]+'_128x128.png';
$('save').onclick=()=>{if(!currentPose||isBusy)return;art.toBlob(blob=>{if(!blob)return;const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=filename();document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),15000)},'image/png')};
if(navigator.share&&navigator.canShare){$('share').hidden=false;$('share').onclick=()=>{if(!currentPose)return;const bytes=Uint8Array.from(atob(art.toDataURL('image/png').split(',')[1]),c=>c.charCodeAt(0));const f=new File([bytes],filename(),{type:'image/png'});if(navigator.canShare({files:[f]})) navigator.share({files:[f],title:'동구 픽셀 엽서'}).catch(e=>{if(e.name!=='AbortError')$('status').textContent='공유되지 않았어요. PNG 저장을 이용해 주세요.'});else $('status').textContent='이 브라우저에서는 PNG 저장을 이용해 주세요.'}};
const studio=$('poseStudio'),frame=$('poseFrame');
let waitingStudio=false,studioSession=0;
$('openStudio').onclick=()=>{
 if(studio.open)return;
 ++studioSession;waitingStudio=false;
 frame.src='../../pose/index.html?postcard=1';
 studio.showModal();
};
$('closeStudio').onclick=()=>studio.close();
studio.addEventListener('close',()=>{++studioSession;waitingStudio=false;frame.removeAttribute('src');$('openStudio').focus()});
window.addEventListener('message',async e=>{
 if(!studio.open||waitingStudio||e.origin!==location.origin||e.source!==frame.contentWindow||e.data?.type!=='donggu:postcard-pose')return;
 waitingStudio=true;
 const session=studioSession;
 const {png}=e.data;
 if(typeof png!=='string'||png.length>180000||!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(png)){waitingStudio=false;return;}
 const img=new Image(); img.src=png;
 try{await img.decode()}catch{if(session===studioSession)waitingStudio=false;return}
 if(!studio.open||!waitingStudio||session!==studioSession)return;
 if(img.naturalWidth!==128||img.naturalHeight!==128){waitingStudio=false;return}
 ++generation;isBusy=false;sample=false;studioSprite=img;currentPose={label:'웹캠 포즈'};
 $('status').textContent='웹캠 포즈를 가져왔어요. 장소와 날씨를 바꾸거나 엽서를 저장할 수 있어요.';
 studio.close();draw();
});
draw();weather();
