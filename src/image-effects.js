function surface(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
// Three separable box passes approximate a Gaussian. Work in premultiplied alpha.
function boxPass(src,dst,w,h,r,vertical){
  const span=vertical?h:w,lines=vertical?w:h,stride=vertical?w*4:4,den=2*r+1;
  for(let line=0;line<lines;line++){
    const base=line*(vertical?4:w*4);
    for(let channel=0;channel<4;channel++){
      const start=base+channel;
      let sum=src[start]*(r+1);
      for(let i=1;i<=r;i++)sum+=src[start+Math.min(span-1,i)*stride];
      for(let p=0;p<span;p++){
        dst[start+p*stride]=sum/den;
        sum+=src[start+Math.min(span-1,p+r+1)*stride]-src[start+Math.max(0,p-r)*stride];
      }
    }
  }
}
function gaussian(src,sigma){
  const w=src.width,h=src.height,c=surface(w,h),dst=c.getContext('2d');
  const bytes=src.getContext('2d').getImageData(0,0,w,h);
  const a=new Float32Array(bytes.data.length),b=new Float32Array(a.length);
  for(let i=0;i<a.length;i+=4){
    const alpha=bytes.data[i+3]/255;
    for(let k=0;k<3;k++)a[i+k]=bytes.data[i+k]*alpha;
    a[i+3]=bytes.data[i+3];
  }
  const ideal=Math.sqrt(4*sigma*sigma+1);
  let lower=Math.floor(ideal);if(lower%2===0)lower--;
  const m=Math.round((12*sigma*sigma-3*lower*lower-12*lower-9)/(-4*lower-4));
  for(let j=0;j<3;j++){
    const r=((j<m?lower:lower+2)-1)/2;
    if(r){boxPass(a,b,w,h,r,false);boxPass(b,a,w,h,r,true);}
  }
  for(let i=0;i<a.length;i+=4){
    const inv=a[i+3]>.1?255/a[i+3]:0;
    for(let k=0;k<3;k++)bytes.data[i+k]=a[i+k]*inv;
    bytes.data[i+3]=a[i+3];
  }
  dst.putImageData(bytes,0,0);return c;
}
function radial(src,amount){
  const w=src.width,h=src.height,c=surface(w,h),out=c.getContext('2d');
  const count=14;out.globalCompositeOperation='lighter';
  for(let i=0;i<count;i++){
    const z=1+amount*.58*i/(count-1);
    out.globalAlpha=1/count;
    out.drawImage(src,(1-z)*w/2,(1-z)*h/2,w*z,h*z);
  }
  return c;
}
function padSurface(src,pad){
  const w=src.width,h=src.height,c=surface(w+2*pad,h+2*pad),x=c.getContext('2d');
  const X=[[0,1,0,pad],[0,w,pad,w],[w-1,1,pad+w,pad]],Y=[[0,1,0,pad],[0,h,pad,h],[h-1,1,pad+h,pad]];
  for(const [sx,sw,dx,dw] of X)for(const [sy,sh,dy,dh] of Y)x.drawImage(src,sx,sy,sw,sh,dx,dy,dw,dh);
  return c;
}
function lensDisc(src,radius){
  const w=src.width,h=src.height,c=surface(w,h),x=c.getContext('2d'),p=Math.ceil(radius)+2;
  const padded=padSurface(src,p),taps=32;
  x.globalCompositeOperation='lighter';x.globalAlpha=1/taps;
  for(let i=0;i<taps;i++){
    const r=radius*Math.sqrt((i+.5)/taps),t=i*2.399963229728653;
    x.drawImage(padded,p+Math.cos(t)*r,p+Math.sin(t)*r,w,h,0,0,w,h);
  }
  return c;
}
function focusBlend(original,blurred,lens){
  const w=original.width,h=original.height,out=surface(w,h),mask=surface(w,h);
  const dest=out.getContext('2d'),ctx=mask.getContext('2d');
  for(let pass=0;pass<2;pass++){
    ctx.globalCompositeOperation='source-over';ctx.clearRect(0,0,w,h);
    ctx.drawImage(pass?blurred:original,0,0);
    ctx.globalCompositeOperation='destination-in';
    ctx.save();let grad,stops;
    if(lens){
      ctx.scale(w,h);grad=ctx.createRadialGradient(.5,.5,.18,.5,.5,.53);
      stops=[[0,1],[1,0]];
    }else{
      grad=ctx.createLinearGradient(0,0,0,h);stops=[[0,0],[.31,0],[.43,1],[.57,1],[.69,0],[1,0]];
    }
    for(const [position,alpha] of stops)grad.addColorStop(position,'rgba(0,0,0,'+(pass?1-alpha:alpha)+')');
    ctx.fillStyle=grad;ctx.fillRect(0,0,lens?1:w,lens?1:h);ctx.restore();
    dest.globalCompositeOperation=pass?'lighter':'source-over';dest.drawImage(mask,0,0);
  }
  return out;
}
export function processed(photo){
  const im=photo.image,n=photo.strength||0;
  if(!n){photo.effectCache=null;return im;}
  const kind=photo.effect||'gaussian',key=kind+':'+n;
  if(photo.effectCache?.key===key)return photo.effectCache.canvas;
  const size=Math.min(1,960/Math.max(im.naturalWidth,im.naturalHeight));
  const w=Math.max(1,Math.round(im.naturalWidth*size)),h=Math.max(1,Math.round(im.naturalHeight*size));
  const amount=n/100,max=Math.max(w,h);
  const src=surface(w,h),ctx=src.getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingQuality='high';ctx.drawImage(im,0,0,w,h);
  let result;
  switch(kind){
    case 'radial':result=radial(src,amount);break;
    case 'lens':result=focusBlend(src,lensDisc(src,1+max*.045*amount),true);break;
    case 'tilt':result=focusBlend(src,gaussian(src,.55+max*.064*amount),false);break;
    case 'pixel':{
      const block=1+max*.105*amount;
      const tiny=surface(Math.max(1,Math.round(w/block)),Math.max(1,Math.round(h/block)));
      const avg=tiny.getContext('2d');avg.imageSmoothingQuality='high';avg.drawImage(src,0,0,tiny.width,tiny.height);
      result=surface(w,h);const out=result.getContext('2d');out.imageSmoothingEnabled=false;out.drawImage(tiny,0,0,w,h);
      break;
    }
    default:result=gaussian(src,.55+max*.045*amount);
  }
  photo.effectCache={key,canvas:result};
  return result;
}
