import jsQR from 'jsqr';
self.onmessage=(event:MessageEvent<{pixels:Uint8ClampedArray;width:number;height:number}>)=>{
  const {pixels,width,height}=event.data, results:string[]=[];
  const scan=(data:Uint8ClampedArray,w:number,h:number)=>{
  for(let attempt=0;attempt<8&&results.length<8;attempt++){
    const qr=jsQR(data,w,h,{inversionAttempts:'attemptBoth'});if(!qr)break;
    if(!results.includes(qr.data))results.push(qr.data);
    const points=[qr.location.topLeftCorner,qr.location.topRightCorner,qr.location.bottomLeftCorner,qr.location.bottomRightCorner];
    const left=Math.max(0,Math.floor(Math.min(...points.map(p=>p.x)))-4),right=Math.min(w,Math.ceil(Math.max(...points.map(p=>p.x)))+4);
    const top=Math.max(0,Math.floor(Math.min(...points.map(p=>p.y)))-4),bottom=Math.min(h,Math.ceil(Math.max(...points.map(p=>p.y)))+4);
    for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){const i=(y*w+x)*4;data[i]=data[i+1]=data[i+2]=data[i+3]=255;}
  }
  };
  scan(pixels,width,height);
  // Multiple codes can confuse finder grouping before the first decode. Scan
  // overlapping quadrants as well, rather than assuming one QR per screenshot.
  const w=Math.ceil(width*.6),h=Math.ceil(height*.6);
  if(width>=160&&height>=160)for(const y of [0,height-h])for(const x of [0,width-w]){
    const region=new Uint8ClampedArray(w*h*4);
    for(let row=0;row<h;row++)region.set(pixels.subarray(((y+row)*width+x)*4,((y+row)*width+x+w)*4),row*w*4);
    scan(region,w,h);
  }
  self.postMessage(results);
};
