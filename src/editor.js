import { processed } from './image-effects.js';

'use strict';
const $ = id => document.getElementById(id);
const canvas = $('canvas'), frame = $('frame'), zoom = $('zoom'), status = $('status'), save = $('save');
const showExport=$('show-export'), exportPanel=$('export-panel'), exportImage=$('export-image'), shareExport=$('share-export');
let exportUrl=null, exportFile=null;
const ctx = canvas.getContext('2d');
const layer = document.createElement('canvas');
const fit = $('fit'), upscale = $('upscale'), paint = $('paint'), background = $('background'), feather = $('feather');
const W = canvas.width, H = canvas.height;
const effect=$('effect'),strength=$('strength'),transparency=$('transparency');
const effectsHelp={
  gaussian:'写真全体を均一にぼかします。',
  radial:'中央から放射状に流れるようにぼかします。',
  lens:'中央の楕円を残し、外側を丸いにじみでぼかします。',
  tilt:'中央の横帯にピントを残し、上下をぼかします。',
  pixel:'写真を四角い色のブロックに置き換えます。'
};
let effectRaf=0;
function scheduleEffect(){
  $('strength-value').value=strength.value+'%';
  $('effect-help').textContent=effectsHelp[effect.value];
  if(!effectRaf)effectRaf=requestAnimationFrame(()=>{effectRaf=0;render();});
}
function flushEffect(){
  if(effectRaf){cancelAnimationFrame(effectRaf);effectRaf=0;render();}
}
let image=null,x=0,y=0,pinch=null,loading=false,exporting=false,active=null,layerDrag=null;
const photos=[];
const MAX=4;
const pointers = new Map();
const clamp = (n, max) => Math.max(-max, Math.min(max, n));
function fadeEdge(context,x0,y0,x1,y1){
  const gradient=context.createLinearGradient(x0,y0,x1,y1);
  gradient.addColorStop(0,'rgba(0,0,0,0)');
  gradient.addColorStop(1,'rgba(0,0,0,1)');
  context.fillStyle=gradient;
  context.fillRect(0,0,W,H);
}
function scalePhoto(im,mode,allow,percent){
  const fitScale=(mode==='contain'?Math.min:Math.max)(W/im.naturalWidth,H/im.naturalHeight);
  const wanted=fitScale*percent/100;
  return allow?wanted:Math.min(wanted,1);
}
function imageScale(percent){return scalePhoto(image,fit.value,upscale.checked,percent);}
function render(){
  ctx.clearRect(0,0,W,H);
  const outline=$('selection');
  outline.hidden=true;
  if(!image){$('scale-note').textContent='';return;}
  if(paint.checked){ctx.fillStyle=background.value;ctx.fillRect(0,0,W,H);}
  Object.assign(active,{x,y,fit:fit.value,upscale:upscale.checked,zoom:Number(zoom.value),feather:Number(feather.value),effect:effect.value,strength:Number(strength.value),transparency:Number(transparency.value)});
  for(let i=photos.length-1;i>=0;i--)drawPhoto(photos[i]);
  x=active.x;y=active.y;
}
function drawPhoto(photo){
  const im=photo.image;
  const scale=scalePhoto(im,photo.fit,photo.upscale,photo.zoom);
  const w=im.naturalWidth*scale,h=im.naturalHeight*scale;
  photo.x=clamp(photo.x,Math.abs(w-W)/2);photo.y=clamp(photo.y,Math.abs(h-H)/2);
  const ax=(W-w)/2+photo.x,ay=(H-h)/2+photo.y,right=ax+w,bottom=ay+h;
  const fade=Math.min(photo.feather,w/2,h/2);
  photo.bounds={ax,ay,right,bottom,w,h,fade};
  ctx.imageSmoothingQuality='high';
  if(photo===active){
    $('scale-note').textContent='選択中：'+im.naturalWidth+' × '+im.naturalHeight+' px ／ 拡大率 約 '+Math.round(scale*100)+'%';
    if(photos.length>1){
      const outline=$('selection');
      outline.style.left=Math.max(0,ax)*100/W+'%';
      outline.style.top=Math.max(0,ay)*100/H+'%';
      outline.style.width=(Math.min(W,right)-Math.max(0,ax))*100/W+'%';
      outline.style.height=(Math.min(H,bottom)-Math.max(0,ay))*100/H+'%';
      outline.hidden=false;
    }
  }
  const opacity=1-(photo.transparency||0)/100;
  if(opacity<=0)return;
  const shown=processed(photo),smooth=!(photo.effect==='pixel'&&photo.strength>0);
  if(fade<=0 || (ax<0 && ay<0 && right>W && bottom>H)){
    ctx.globalAlpha=opacity;ctx.imageSmoothingEnabled=smooth;ctx.drawImage(shown,ax,ay,w,h);
    ctx.imageSmoothingEnabled=true;ctx.globalAlpha=1;
    return;
  }
  if(layer.width!==W||layer.height!==H){layer.width=W;layer.height=H;}
  const mask=layer.getContext('2d');
  mask.globalCompositeOperation='source-over';
  mask.clearRect(0,0,W,H);
  mask.imageSmoothingQuality='high';
  mask.imageSmoothingEnabled=smooth;mask.drawImage(shown,ax,ay,w,h);
  mask.globalCompositeOperation='destination-in';
  if(ax>=0) fadeEdge(mask,ax,0,ax+fade,0);
  if(right<=W) fadeEdge(mask,right,0,right-fade,0);
  if(ay>=0) fadeEdge(mask,0,ay,0,ay+fade);
  if(bottom<=H) fadeEdge(mask,0,bottom,0,bottom-fade);
  mask.globalCompositeOperation='source-over';
  ctx.globalAlpha=opacity;ctx.drawImage(layer,0,0);ctx.globalAlpha=1;
}
function reset(){x=0;y=0;zoom.value='100';$('pct').value='100%';pointers.clear();pinch=null;render();}
function message(value, error=false){status.textContent=value;status.classList.toggle('err',error);}
function updateControls(){
  $('file').disabled=loading||photos.length>=MAX;
  $('pick-text').textContent=photos.length===MAX?'4枚まで追加済み':photos.length?'写真を追加':'写真を選ぶ（最大4枚）';
  $('layer-panel').hidden=photos.length===0;
  $('layer-count').textContent=photos.length+' / '+MAX;
  $('placeholder').hidden=photos.length>0;
  frame.classList.toggle('ready',photos.length>0);
  zoom.disabled=$('reset').disabled=$('format').disabled=fit.disabled=upscale.disabled=feather.disabled=effect.disabled=strength.disabled=transparency.disabled=!image;
  save.disabled=showExport.disabled=!image||loading||exporting;
}
function choose(photo,focus=false){
  flushEffect();
  active=photo||null;image=active?.image??null;
  pointers.clear();pinch=null;
  if(active){
    x=active.x;y=active.y;zoom.value=String(active.zoom);fit.value=active.fit;
    upscale.checked=active.upscale;feather.value=String(active.feather);
    effect.value=active.effect||'gaussian';strength.value=String(active.strength||0);
    $('strength-value').value=strength.value+'%';$('effect-help').textContent=effectsHelp[effect.value];
    transparency.value=String(active.transparency||0);$('transparency-value').value=transparency.value+'%';
    $('pct').value=zoom.value+'%';$('feather-value').value=feather.value+' px';
  }
  updateControls();render();refreshList(focus?'name':'');
}
function refreshList(focus=''){
  const list=$('layer-list');list.replaceChildren();
  photos.forEach((photo,i)=>{
    const row=document.createElement('li');
    const grip=document.createElement('button');grip.type='button';grip.className='layer-grip';grip.textContent='⠿';
    grip.setAttribute('aria-label',photo.name+'の重ね順を変更（上下矢印キーでも移動）');
    grip.title='上下にドラッグして重ね順を変更';grip.disabled=photos.length<2||loading;
    grip.addEventListener('pointerdown',e=>startLayerDrag(e,grip,row,i));
    grip.addEventListener('pointermove',trackLayerDrag);
    grip.addEventListener('pointerup',e=>finishLayerDrag(e,true));
    grip.addEventListener('pointercancel',e=>finishLayerDrag(e,false));
    grip.addEventListener('lostpointercapture',e=>finishLayerDrag(e,false));
    grip.addEventListener('keydown',e=>{
      if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return;
      e.preventDefault();const to=i+(e.key==='ArrowUp'?-1:1);
      if(to>=0&&to<photos.length){active=photo;choose(photo);moveLayer(i,to,true);}
    });
    const name=document.createElement('button');name.type='button';name.className='layer-name';name.textContent=photo.name;
    name.setAttribute('aria-pressed',String(photo===active));name.title=photo.name;
    let dragged=false;
    name.addEventListener('pointerdown',e=>{dragged=false;startLayerDrag(e,name,row,i);});
    name.addEventListener('pointermove',trackLayerDrag);
    name.addEventListener('pointerup',e=>{dragged=finishLayerDrag(e,true,'name');});
    name.addEventListener('pointercancel',e=>{dragged=finishLayerDrag(e,false);});
    name.addEventListener('lostpointercapture',e=>{if(layerDrag)dragged=finishLayerDrag(e,false);});
    name.addEventListener('click',e=>{if(!dragged||e.detail===0)choose(photo,true);dragged=false;});
    const del=document.createElement('button');del.type='button';del.className='layer-remove';del.disabled=loading;
    del.title='写真を削除';
    const trash=document.createElement('span');trash.className='trash-icon';trash.setAttribute('aria-hidden','true');del.append(trash);
    del.setAttribute('aria-label',photo.name+'を削除');
    del.addEventListener('click',()=>{photos.splice(i,1);choose(photo===active?photos[Math.min(i,photos.length-1)]:active,true);message(photos.length?'写真を1枚削除しました。':'写真を選んでください。');if(!photos.length)$('file').focus();});
    row.append(grip,name,del);list.append(row);
    if(photo===active&&focus)(focus==='grip'?grip:name).focus();
  });
}
function moveLayer(from,to,focus=''){
  if(from===to)return;
  const [photo]=photos.splice(from,1);
  photos.splice(to,0,photo);
  render();refreshList();
  const row=$('layer-list').children[to];
  if(focus==='name')row?.children[1]?.focus();
  else if(focus)row?.firstElementChild?.focus();
  message(photo.name+'の重ね順を変更しました。');
}
function startLayerDrag(e,grip,row,index){
  if(e.button!==0||layerDrag||photos.length<2||loading)return;
  layerDrag={id:e.pointerId,from:index,to:index,row,over:null,started:false,px:e.clientX,py:e.clientY};
  grip.setPointerCapture(e.pointerId);
}
function trackLayerDrag(e){
  const d=layerDrag;if(!d||d.id!==e.pointerId)return;
  if(!d.started&&Math.hypot(e.clientX-d.px,e.clientY-d.py)<4)return;
  d.started=true;d.row.classList.add('dragging');
  d.over?.classList.remove('drop-before','drop-after');d.over=null;
  const list=$('layer-list'),box=list.getBoundingClientRect();
  if(e.clientX<box.left-20||e.clientX>box.right+20||e.clientY<box.top-24||e.clientY>box.bottom+24){d.to=d.from;return;}
  const rows=Array.from(list.children);
  let slot=rows.findIndex(row=>{const r=row.getBoundingClientRect();return e.clientY<(r.top+r.bottom)/2;});
  if(slot<0)slot=rows.length;
  d.to=slot>d.from?slot-1:slot;
  if(d.to!==d.from){
    d.over=rows[Math.min(slot,rows.length-1)];
    d.over.classList.add(slot===rows.length?'drop-after':'drop-before');
  }
}
function finishLayerDrag(e,commit,focus='grip'){
  const d=layerDrag;if(!d||d.id!==e.pointerId)return false;
  layerDrag=null;d.row.classList.remove('dragging');
  d.over?.classList.remove('drop-before','drop-after');
  if(commit&&d.started)moveLayer(d.from,d.to,focus);
  return d.started;
}
const HIT=96;
function alphaSample(image){
  try{
    const c=document.createElement('canvas');c.width=c.height=HIT;
    const context=c.getContext('2d',{willReadFrequently:true});
    context.drawImage(image,0,0,HIT,HIT);
    const rgba=context.getImageData(0,0,HIT,HIT).data;
    if(!rgba.some((value,i)=>i%4===3&&value<250))return null;
    return Uint8Array.from({length:HIT*HIT},(_,i)=>rgba[i*4+3]);
  }catch{return null;}
}
function photoAt(point){
  const px=point.x+W/2,py=point.y+H/2;
  for(const photo of photos){
    const b=photo.bounds;
    if(!b||px<b.ax||px>=b.right||py<b.ay||py>=b.bottom)continue;
    let a=1;
    if(photo.alpha){
      const col=Math.floor((px-b.ax)*HIT/b.w),row=Math.floor((py-b.ay)*HIT/b.h);
      a=photo.alpha[row*HIT+col]/255;
    }
    if(b.fade>0){
      if(b.ax>=0)a*=Math.min(1,(px-b.ax)/b.fade);
      if(b.ay>=0)a*=Math.min(1,(py-b.ay)/b.fade);
      if(b.right<=W)a*=Math.min(1,(b.right-px)/b.fade);
      if(b.bottom<=H)a*=Math.min(1,(b.bottom-py)/b.fade);
    }
    if(a*(1-(photo.transparency||0)/100)>.03)return photo;
  }
  return null;
}
function arrange(batch){
  batch.forEach((photo,i)=>{
    photo.fit='contain';photo.zoom=44;
    photo.x=(i%2===0?-1:1)*W/4;
    photo.y=batch.length===2?0:(i<2?-1:1)*H/4;
  });
}
async function load(files){
  if(loading)return;
  const incoming=Array.from(files??[]);
  if(!incoming.length)return;
  if(photos.length>=MAX){message('写真は最大4枚です。追加するには写真を1枚削除してください。',true);return;}
  loading=true;updateControls();refreshList();message('画像を読み込み中…');
  const first=photos.length===0,added=[];
  let rejected=0,skipped=0;
  for(const file of incoming){
    if(photos.length+added.length>=MAX){skipped++;continue;}
    if(!/^image\/(?:jpeg|png|webp|avif|gif|bmp)$/i.test(file.type)&&!(file.type===''&&/\.(?:jpe?g|png|webp|avif|gif|bmp)$/i.test(file.name))){rejected++;continue;}
    const url=URL.createObjectURL(file);
    try{
      const picked=new Image();picked.src=url;await picked.decode();
      const alone=first&&!added.length;
      added.push({image:picked,alpha:alphaSample(picked),name:file.name||'写真',x:0,y:0,fit:alone?'cover':'contain',zoom:alone?100:44,upscale:true,feather:0,effect:'gaussian',strength:0,transparency:0});
    }catch{rejected++;}finally{URL.revokeObjectURL(url);}
  }
  if(first&&added.length>1)arrange(added);
  photos.unshift(...added);
  loading=false;choose(added[0]||active);
  const details=[added.length?added.length+'枚追加しました。':'新しい写真は追加されませんでした。'];
  if(skipped)details.push('最大4枚のため、'+skipped+'枚は追加していません。');
  if(rejected)details.push(rejected+'枚を開けませんでした。JPEG、PNG、WebP、AVIF、GIF、BMPに対応しています。');
  message(details.join(' '),!added.length);
}
$('file').addEventListener('change',e=>{load(e.target.files);e.target.value='';});
for(const id of ['normal','expanded','safe']){
  const toggle=$(id+'-toggle'), overlay=$(id);
  const sync=()=>{overlay.hidden=!toggle.checked;};
  toggle.addEventListener('change',sync);sync();
}
$('reset').addEventListener('click',reset);
zoom.addEventListener('input',()=>{$('pct').value=zoom.value+'%';render();});
fit.addEventListener('change',reset);
upscale.addEventListener('change',render);
paint.addEventListener('change',()=>{background.disabled=!paint.checked;render();});
background.addEventListener('input',render);
feather.addEventListener('input',()=>{$('feather-value').value=feather.value+' px';render();});
effect.addEventListener('change',scheduleEffect);
strength.addEventListener('input',scheduleEffect);
transparency.addEventListener('input',()=>{$('transparency-value').value=transparency.value+'%';render();});
frame.addEventListener('dragover',e=>{e.preventDefault();frame.classList.add('over');});
frame.addEventListener('dragleave',()=>frame.classList.remove('over'));
frame.addEventListener('drop',e=>{e.preventDefault();frame.classList.remove('over');load(e.dataTransfer.files);});
function coords(event){
  const rect=canvas.getBoundingClientRect();
  return {x:(event.clientX-rect.left)*W/rect.width-W/2,y:(event.clientY-rect.top)*H/rect.height-H/2};
}
function pair(){
  const [a,b]=pointers.values();
  return {center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance:Math.hypot(a.x-b.x,a.y-b.y)};
}
function zoomAround(percent,before,after,base){
  const next=Math.min(Number(zoom.max),Math.max(Number(zoom.min),Math.round(percent)));
  const ratio=imageScale(next)/base.scale;
  x=after.x-(before.x-base.x)*ratio;
  y=after.y-(before.y-base.y)*ratio;
  zoom.value=String(next);$('pct').value=next+'%';render();
}
function snapshot(){const percent=Number(zoom.value);return {x,y,percent,scale:imageScale(percent)};}
frame.addEventListener('pointerdown',e=>{
  if(!image||pointers.size>=2||e.button!==0)return;
  const point=coords(e);
  if(!pointers.size){
    const hit=photoAt(point);
    if(!hit)return;
    if(hit!==active)choose(hit);
  }
  pointers.set(e.pointerId,point);frame.setPointerCapture(e.pointerId);
  if(pointers.size===2)pinch={...pair(),base:snapshot()};
});
frame.addEventListener('pointermove',e=>{
  const prev=pointers.get(e.pointerId);
  if(!prev)return;
  const point=coords(e);pointers.set(e.pointerId,point);
  if(pointers.size===2 && pinch){
    const now=pair();
    if(pinch.distance<1){pinch={...now,base:snapshot()};return;}
    zoomAround(pinch.base.percent*now.distance/pinch.distance,pinch.center,now.center,pinch.base);
  }else{
    x+=point.x-prev.x;y+=point.y-prev.y;render();
  }
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])frame.addEventListener(event,e=>{
  if(pointers.delete(e.pointerId))pinch=null;
});
frame.addEventListener('wheel',e=>{
  if(!image||!e.ctrlKey||pointers.size)return;
  e.preventDefault();
  const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?300:1);
  const point=coords(e),base=snapshot();
  zoomAround(base.percent*Math.exp(Math.max(-.35,Math.min(.35,-delta*.012))),point,point,base);
},{passive:false});
frame.addEventListener('keydown',e=>{
  if(!image)return;
  const step=e.shiftKey?5:25;
  switch(e.key){case 'ArrowLeft':x-=step;break;case 'ArrowRight':x+=step;break;case 'ArrowUp':y-=step;break;case 'ArrowDown':y+=step;break;default:return;}
  e.preventDefault();render();
});
function exportHeader(present){
  if(!image||loading||exporting)return;
  flushEffect();
  exporting=true;save.disabled=showExport.disabled=true;
  const jpeg=$('format').value==='image/jpeg';
  let source=canvas;
  if(jpeg){
    const copy=document.createElement('canvas');copy.width=W;copy.height=H;
    const out=copy.getContext('2d');out.fillStyle='#fff';out.fillRect(0,0,W,H);out.drawImage(canvas,0,0);
    source=copy;
  }
  source.toBlob(blob=>{
    exporting=false;save.disabled=showExport.disabled=!image||loading;
    if(!blob){message('画像を書き出せませんでした。',true);return;}
    const filename='threads-header-1920x1920.'+(jpeg?'jpg':'png');
    if(present){showSavedImage(blob,filename);return;}
    const a=document.createElement('a'), url=URL.createObjectURL(blob);
    a.href=url;a.download=filename;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  },jpeg?'image/jpeg':'image/png',0.94);
}

function showSavedImage(blob,filename){
  const previousUrl=exportUrl;
  exportUrl=URL.createObjectURL(blob);
  exportImage.src=exportUrl;
  if(previousUrl)URL.revokeObjectURL(previousUrl);
  exportFile=null;
  if(typeof navigator.share==='function'&&typeof navigator.canShare==='function'){
    const candidate=new File([blob],filename,{type:blob.type});
    if(navigator.canShare({files:[candidate]}))exportFile=candidate;
  }
  shareExport.hidden=!exportFile;
  $('share-status').textContent='';
  exportPanel.hidden=false;
  $('export-title').focus();
}

save.addEventListener('click',()=>exportHeader(false));
showExport.addEventListener('click',()=>exportHeader(true));
shareExport.addEventListener('click',async()=>{
  if(!exportFile)return;
  $('share-status').textContent='';
  try{await navigator.share({files:[exportFile]});}
  catch(error){
    if(error.name!=='AbortError')$('share-status').textContent='共有できませんでした。画像を長押し（PCでは右クリック）して保存してください。';
  }
});
