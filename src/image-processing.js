import { appState } from './core/state.js';
import { loadImageFromFile, fitCanvasToImage } from './utils/image.js';

const MAX_PIXELS = 3_240_000;
let originalPixels = null;
let imageUrl = null;
let cleanedImage = null;

function elements() {
  return Object.fromEntries(['imageInput','chooseImageButton','uploadStatus','dropZone','editor','originalCanvas','processedCanvas','cleanupCanvas','thresholdSlider','thresholdValue','cleanupSlider','cleanupValue','invertToggle','grayscaleToggle','resetButton','imageMeta','imageStats','analyzeButton','analysisCard','analysisCanvas','analysisStats','cleanupStats','vectorizeButton','segmentLengthSlider','segmentLengthValue','mergeToleranceSlider','mergeToleranceValue','supportSlider','supportValue','vectorCanvas','vectorStats','networkCanvas','networkStats','junctionStats'].map(id => [id, document.getElementById(id)]));
}

export function initImageProcessing() {
  const el = elements();
  el.chooseImageButton.addEventListener('click', () => el.imageInput.click());
  el.imageInput.addEventListener('change', () => {
    const file = el.imageInput.files?.[0];
    if (file) processFile(file);
    else el.uploadStatus.textContent = 'No file selected';
    el.imageInput.value = '';
  });
  el.thresholdSlider.addEventListener('input', () => {
    appState.image.threshold = Number(el.thresholdSlider.value);
    el.thresholdValue.textContent = el.thresholdSlider.value;
    renderProcessed();
  });
  el.cleanupSlider.addEventListener('input', () => {
    appState.image.cleanupMin = Number(el.cleanupSlider.value);
    el.cleanupValue.textContent = el.cleanupSlider.value + ' px';
    renderCleanup();
  });
  el.invertToggle.addEventListener('change', () => {
    appState.image.invert = el.invertToggle.checked;
    renderProcessed();
  });
  el.grayscaleToggle.addEventListener('change', () => {
    appState.image.grayscale = el.grayscaleToggle.checked;
    renderProcessed();
  });
  el.resetButton.addEventListener('click', resetControls);
  el.analyzeButton.addEventListener('click', analyzeRegions);
  el.vectorizeButton.addEventListener('click', detectSegments);
  el.mergeToleranceSlider.addEventListener('input', () => { appState.image.mergeTolerance=Number(el.mergeToleranceSlider.value); el.mergeToleranceValue.textContent=el.mergeToleranceSlider.value+' px'; if(cleanedImage)detectSegments(); });
  el.supportSlider.addEventListener('input', () => { appState.image.minSupport=Number(el.supportSlider.value); el.supportValue.textContent=el.supportSlider.value+' scans'; if(cleanedImage)detectSegments(); });
  el.segmentLengthSlider.addEventListener('input', () => { appState.image.minSegment = Number(el.segmentLengthSlider.value); el.segmentLengthValue.textContent=el.segmentLengthSlider.value+' px'; if(cleanedImage)detectSegments(); });
  ['dragenter','dragover'].forEach(eventName => el.dropZone.addEventListener(eventName, event => {
    event.preventDefault();
    el.dropZone.classList.add('dragging');
  }));
  ['dragleave','drop'].forEach(eventName => el.dropZone.addEventListener(eventName, event => {
    event.preventDefault();
    el.dropZone.classList.remove('dragging');
  }));
  el.dropZone.addEventListener('drop', event => {
    const file = event.dataTransfer?.files?.[0];
    if (file) processFile(file);
  });
}

async function processFile(file) {
  const el = elements();
  el.uploadStatus.textContent = 'Loading: ' + file.name + ' …';
  try {
    const loaded = await loadImageFromFile(file);
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = loaded.url;
    appState.sourceImage = loaded.image;
    const maxDimension = Math.floor(Math.sqrt(MAX_PIXELS));
    const size = fitCanvasToImage(el.originalCanvas, loaded.image, maxDimension);
    appState.image.width = size.width;
    appState.image.height = size.height;
    originalPixels = el.originalCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0,0,size.width,size.height);
    for (const canvas of [el.processedCanvas,el.cleanupCanvas,el.analysisCanvas,el.vectorCanvas,el.networkCanvas]) {
      canvas.width=size.width; canvas.height=size.height;
    }
    el.editor.classList.remove('hidden');
    el.analysisCard.classList.add('hidden');
    el.imageMeta.textContent = file.name + ' · ' + size.width.toLocaleString() + ' × ' + size.height.toLocaleString();
    renderProcessed();
    el.uploadStatus.textContent = 'Loaded: ' + file.name;
    el.editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    el.uploadStatus.textContent = 'ERROR: ' + (error.message || String(error));
    el.imageStats.textContent = error.message || 'Image import failed.';
    console.error('2dMapConvert import failed:', error);
  }
}

function renderProcessed() {
  if (!originalPixels) return;
  const el = elements();
  const { width, height, data } = originalPixels;
  const output = el.processedCanvas.getContext('2d').createImageData(width,height);
  const threshold = appState.image.threshold;
  let black = 0;
  for (let i=0; i<data.length; i+=4) {
    const gray = appState.image.grayscale
      ? Math.round(data[i]*.299 + data[i+1]*.587 + data[i+2]*.114)
      : Math.max(data[i],data[i+1],data[i+2]);
    let value = gray < threshold ? 0 : 255;
    if (appState.image.invert) value = 255-value;
    output.data[i]=output.data[i+1]=output.data[i+2]=value;
    output.data[i+3]=data[i+3];
    if (value===0) black++;
  }
  el.processedCanvas.getContext('2d').putImageData(output,0,0);
  const total=width*height;
  const percent=black/total*100;
  el.imageStats.textContent='Black: '+percent.toFixed(1)+'% · White: '+(100-percent).toFixed(1)+'% · '+width.toLocaleString()+' × '+height.toLocaleString()+' px';
  appState.processedImage=output;
  el.analysisCard.classList.add('hidden');
  renderCleanup();
}

function renderCleanup() {
  if (!appState.processedImage) return;
  const el=elements();
  const {width,height,data}=appState.processedImage;
  const total=width*height;
  const minSize=Number.isFinite(appState.image.cleanupMin)?appState.image.cleanupMin:3;
  const visited=new Uint8Array(total);
  const queue=new Int32Array(Math.min(total, Math.max(64,minSize+8)));
  const out=el.cleanupCanvas.getContext('2d').createImageData(width,height);
  // Copy source mask first. Only tiny components are visited and removed.
  for(let i=0;i<total;i++){
    const p=i*4, black=data[p]===0?0:255;
    out.data[p]=out.data[p+1]=out.data[p+2]=black;out.data[p+3]=255;
  }
  let components=0,removed=0,keptTiny=0;
  if(minSize>0){
    for(let seed=0;seed<total;seed++){
      if(visited[seed]||data[seed*4]!==0)continue;
      components++;
      let head=0,tail=0;queue[tail++]=seed;visited[seed]=1;
      // Stop exploring as soon as component is proven large enough.
      while(head<tail && tail<minSize){
        const cur=queue[head++],x=cur%width,y=(cur/width)|0;
        if(x>0){const n=cur-1;if(!visited[n]&&data[n*4]===0){visited[n]=1;queue[tail++]=n;}}
        if(x+1<width){const n=cur+1;if(!visited[n]&&data[n*4]===0){visited[n]=1;queue[tail++]=n;}}
        if(y>0){const n=cur-width;if(!visited[n]&&data[n*4]===0){visited[n]=1;queue[tail++]=n;}}
        if(y+1<height){const n=cur+width;if(!visited[n]&&data[n*4]===0){visited[n]=1;queue[tail++]=n;}}
      }
      if(tail<minSize){
        removed+=tail;
        for(let q=0;q<tail;q++){const p=queue[q]*4;out.data[p]=out.data[p+1]=out.data[p+2]=255;}
      } else keptTiny++;
    }
  }
  el.cleanupCanvas.getContext('2d').putImageData(out,0,0);
  cleanedImage=out;
  const thickness=estimateRunThickness(out,width,height);
  el.cleanupStats.textContent='Small components checked: '+components.toLocaleString()+' · retained (≥ '+minSize+' px): '+keptTiny.toLocaleString()+' · removed pixels: '+removed.toLocaleString()+' · estimated line width: '+(thickness||'not enough data')+' px. Approximation from sampled horizontal/vertical black runs.';

}

function analyzeRegions() {
  const source=cleanedImage||appState.processedImage;
  if (!source) return;
  const el=elements();
  const {width,height,data}=source;
  const total=width*height;
  const visited=new Uint8Array(total);
  const queue=new Int32Array(total);
  const ctx=el.analysisCanvas.getContext('2d');
  const out=ctx.createImageData(width,height);
  for(let i=0;i<total;i++){
    const p=i*4;
    if(data[p]===0){out.data[p]=out.data[p+1]=out.data[p+2]=24;out.data[p+3]=255;}
    else out.data[p+3]=255;
  }
  const palette=[[69,160,255],[255,178,71],[87,211,151],[196,119,255],[255,110,132],[80,210,220],[236,220,91],[149,174,255],[255,139,82],[119,225,130]];
  const minArea=Math.max(8,Math.floor(total*0.00003));
  let componentCount=0,kept=0,largest=0;
  for(let seed=0;seed<total;seed++){
    const pixel=seed*4;
    if(visited[seed]||data[pixel]===0)continue;
    componentCount++;
    let head=0,tail=0;queue[tail++]=seed;visited[seed]=1;
    while(head<tail){
      const current=queue[head++],x=current%width,y=(current/width)|0;
      if(x>0){const n=current-1;if(!visited[n]&&data[n*4]!==0){visited[n]=1;queue[tail++]=n;}}
      if(x+1<width){const n=current+1;if(!visited[n]&&data[n*4]!==0){visited[n]=1;queue[tail++]=n;}}
      if(y>0){const n=current-width;if(!visited[n]&&data[n*4]!==0){visited[n]=1;queue[tail++]=n;}}
      if(y+1<height){const n=current+width;if(!visited[n]&&data[n*4]!==0){visited[n]=1;queue[tail++]=n;}}
    }
    if(tail>largest)largest=tail;
    if(tail<minArea)continue;
    kept++;
    const color=palette[(kept-1)%palette.length];
    for(let q=0;q<tail;q++){const p=queue[q]*4;out.data[p]=color[0];out.data[p+1]=color[1];out.data[p+2]=color[2];out.data[p+3]=255;}
  }
  ctx.putImageData(out,0,0);
  el.analysisCard.classList.remove('hidden');
  el.analysisStats.textContent='Detected '+componentCount.toLocaleString()+' white regions · '+kept.toLocaleString()+' shown · largest: '+largest.toLocaleString()+' pixels. 4-direction connectivity, using cleaned mask.';
  el.analysisCard.scrollIntoView({behavior:'smooth',block:'nearest'});
}

function resetControls() {
  const el=elements();
  appState.image.threshold=128;
  appState.image.cleanupMin=3;
  appState.image.invert=false;
  appState.image.grayscale=true;
  el.thresholdSlider.value='128';
  el.thresholdValue.textContent='128';
  el.cleanupSlider.value='3';
  el.cleanupValue.textContent='3 px';
  el.invertToggle.checked=false;
  el.grayscaleToggle.checked=true;
  renderProcessed();
}

function estimateRunThickness(mask,width,height) {
  const d=mask.data, hist=new Uint32Array(25);
  // Sample every 4th row/column to keep mobile work bounded.
  for(let y=0;y<height;y+=4){
    let run=0;
    for(let x=0;x<width;x++){
      if(d[(y*width+x)*4]===0)run++;
      else if(run>0){if(run<=24)hist[run]++;run=0;}
    }
    if(run>0&&run<=24)hist[run]++;
  }
  for(let x=0;x<width;x+=4){
    let run=0;
    for(let y=0;y<height;y++){
      if(d[(y*width+x)*4]===0)run++;
      else if(run>0){if(run<=24)hist[run]++;run=0;}
    }
    if(run>0&&run<=24)hist[run]++;
  }
  let best=0,bestCount=0;
  // Ignore 1px runs as they are often noise; this is only a rough estimate.
  for(let i=2;i<=12;i++)if(hist[i]>bestCount){best=i;bestCount=hist[i];}
  return bestCount>8?best:null;
}

function detectSegments() {
  const mask=cleanedImage||appState.processedImage;
  if(!mask)return;
  const el=elements(),{width,height,data}=mask;
  const minLen=Number(appState.image.minSegment||24), tolerance=Number(appState.image.mergeTolerance||3), minSupport=Number(appState.image.minSupport||2);
  for(const canvas of [el.vectorCanvas,el.networkCanvas]){canvas.width=width;canvas.height=height;}\n  const ctx=el.vectorCanvas.getContext('2d'),out=ctx.createImageData(width,height);
  for(let i=0;i<width*height;i++){const p=i*4,v=data[p]===0?35:255;out.data[p]=out.data[p+1]=out.data[p+2]=v;out.data[p+3]=255;}
  const hRuns=[],vRuns=[];
  for(let y=0;y<height;y++){let start=-1;for(let x=0;x<=width;x++){const black=x<width&&data[(y*width+x)*4]===0;if(black&&start<0)start=x;if(!black&&start>=0){if(x-start>=minLen)hRuns.push({pos:y,a:start,b:x-1});start=-1;}}}
  for(let x=0;x<width;x++){let start=-1;for(let y=0;y<=height;y++){const black=y<height&&data[(y*width+x)*4]===0;if(black&&start<0)start=y;if(!black&&start>=0){if(y-start>=minLen)vRuns.push({pos:x,a:start,b:y-1});start=-1;}}}
  function mergeRuns(runs){
    runs.sort((u,v)=>u.pos-v.pos||u.a-v.a);
    const merged=[];
    for(const r of runs){
      let target=null;
      for(let i=merged.length-1;i>=0;i--){
        const m=merged[i];if(r.pos-m.pos>tolerance)break;
        const overlap=Math.min(m.b,r.b)-Math.max(m.a,r.a)+1;
        const shorter=Math.min(m.b-m.a+1,r.b-r.a+1);
        if(overlap>=Math.max(1,shorter*.35)){target=m;break;}
      }
      if(target){target.pos=(target.pos*target.count+r.pos)/(target.count+1);target.a=Math.min(target.a,r.a);target.b=Math.max(target.b,r.b);target.count++;}
      else merged.push({...r,count:1});
    }
    return merged;
  }
  const hmAll=mergeRuns(hRuns),vmAll=mergeRuns(vRuns);
  const hm=hmAll.filter(r=>r.count>=minSupport),vm=vmAll.filter(r=>r.count>=minSupport);
  function confidenceColor(r){return r.count>=4?[55,205,125]:r.count>=2?[255,195,65]:[245,90,90];}
  function paintH(r){const y=Math.round(r.pos),col=confidenceColor(r);for(let x=Math.max(0,r.a);x<=Math.min(width-1,r.b);x++){const p=(y*width+x)*4;out.data[p]=col[0];out.data[p+1]=col[1];out.data[p+2]=col[2];}}
  function paintV(r){const x=Math.round(r.pos),col=confidenceColor(r);for(let y=Math.max(0,r.a);y<=Math.min(height-1,r.b);y++){const p=(y*width+x)*4;out.data[p]=col[0];out.data[p+1]=col[1];out.data[p+2]=col[2];}}
  hm.forEach(paintH);vm.forEach(paintV);ctx.putImageData(out,0,0);
  // Build a second, less cluttered preview by merging nearby collinear segments.
  function consolidate(lines,axis){
    const sorted=[...lines].sort((a,b)=>a.pos-b.pos||a.a-b.a),result=[];
    const gapLimit=Math.max(3,Math.round(tolerance*2));
    for(const line of sorted){
      let match=null;
      for(let i=result.length-1;i>=0;i--){
        const prev=result[i];if(line.pos-prev.pos>tolerance)break;
        if(line.a<=prev.b+gapLimit && line.b>=prev.a-gapLimit){match=prev;break;}
      }
      if(match){const weight=match.count;match.pos=(match.pos*weight+line.pos*(line.count||1))/(weight+(line.count||1));match.a=Math.min(match.a,line.a);match.b=Math.max(match.b,line.b);match.count+=line.count||1;}
      else result.push({...line,count:line.count||1,axis});
    }
    return result;
  }
  const networkH=consolidate(hm,'h'),networkV=consolidate(vm,'v');
  const nctx=el.networkCanvas.getContext('2d'),network=nctx.createImageData(width,height);
  for(let i=0;i<width*height;i++){const p=i*4;network.data[p]=network.data[p+1]=network.data[p+2]=data[p]===0?245:255;network.data[p+3]=255;}
  function drawNetworkLine(line,axis,color){
    const pos=Math.round(line.pos),[r,g,b]=color;
    if(axis==='h'){for(let x=Math.max(0,line.a);x<=Math.min(width-1,line.b);x++){const p=(pos*width+x)*4;network.data[p]=r;network.data[p+1]=g;network.data[p+2]=b;}}
    else {for(let y=Math.max(0,line.a);y<=Math.min(height-1,line.b);y++){const p=(y*width+pos)*4;network.data[p]=r;network.data[p+1]=g;network.data[p+2]=b;}}
  }
  networkH.forEach(line=>drawNetworkLine(line,'h',[220,65,65]));networkV.forEach(line=>drawNetworkLine(line,'v',[55,110,225]));
  nctx.putImageData(network,0,0);
  el.networkStats.textContent='Consolidated: '+networkH.length+' horizontal / '+networkV.length+' vertical lines. Small collinear gaps up to '+gapLimit+' px are bridged for preview only; original mask remains unchanged.';

  const confidence={high:0,medium:0,low:0};for(const r of [...hm,...vm]){if(r.count>=4)confidence.high++;else if(r.count>=2)confidence.medium++;else confidence.low++;}
  // Mark candidate endpoints and intersections for topology inspection.
  let junctions=0;
  const radius=Math.max(2,Math.round(Math.min(width,height)/220));
  ctx.save();
  ctx.fillStyle='#ffe45e';
  for(const h of hm)for(const v of vm){
    if(v.pos>=h.a&&v.pos<=h.b&&h.pos>=v.a&&h.pos<=v.b){
      ctx.beginPath();ctx.arc(v.pos,h.pos,radius,0,Math.PI*2);ctx.fill();junctions++;
    }
  }
  // Cyan circles show endpoints of the merged line candidates.
  ctx.fillStyle='#48e6ef';
  let endpoints=0;
  for(const h of hm){for(const x of [h.a,h.b]){ctx.beginPath();ctx.arc(x,h.pos,radius+1,0,Math.PI*2);ctx.fill();endpoints++;}}
  for(const v of vm){for(const y of [v.a,v.b]){ctx.beginPath();ctx.arc(v.pos,y,radius+1,0,Math.PI*2);ctx.fill();endpoints++;}}
  ctx.restore();
  el.vectorStats.textContent='Confidence: '+confidence.high.toLocaleString()+' high (green) · '+confidence.medium.toLocaleString()+' medium (yellow) · '+confidence.low.toLocaleString()+' low (red). Confidence is scanline repeatability, not proof of a wall. Raw runs: '+hRuns.length.toLocaleString()+' H / '+vRuns.length.toLocaleString()+' V · merged candidates: '+hmAll.length.toLocaleString()+' H / '+vmAll.length.toLocaleString()+' V · displayed: '+hm.length.toLocaleString()+' H / '+vm.length.toLocaleString()+' V · merge tolerance: '+tolerance+' px · support ≥ '+minSupport+' scans (filtered '+(hmAll.length-hm.length)+' H / '+(vmAll.length-vm.length)+' V). Nearby parallel scanlines with overlapping spans are grouped; these are still candidates, not final walls.';
  el.junctionStats.textContent='Topology markers: '+junctions.toLocaleString()+' junction candidates (yellow) · '+endpoints.toLocaleString()+' candidate endpoints (cyan). Crossings/endpoints are geometric guesses; support filtering removes weak single-scan candidates but patterns may remain.';

}
