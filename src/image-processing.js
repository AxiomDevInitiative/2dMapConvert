import { appState } from './core/state.js';
import { loadImageFromFile, fitCanvasToImage } from './utils/image.js';

const MAX_PIXELS = 3_240_000;
let originalPixels = null;
let imageUrl = null;

function elements() {
  return Object.fromEntries(['imageInput','dropZone','editor','originalCanvas','processedCanvas','thresholdSlider','thresholdValue','invertToggle','grayscaleToggle','resetButton','imageMeta','imageStats'].map(id => [id, document.getElementById(id)]));
}

export function initImageProcessing() {
  const el = elements();
  el.imageInput.addEventListener('change', () => {
    const file = el.imageInput.files?.[0];
    if (file) processFile(file);
  });
  el.thresholdSlider.addEventListener('input', () => {
    appState.image.threshold = Number(el.thresholdSlider.value);
    el.thresholdValue.textContent = el.thresholdSlider.value;
    renderProcessed();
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
    el.processedCanvas.width = size.width;
    el.processedCanvas.height = size.height;
    el.editor.classList.remove('hidden');
    el.imageMeta.textContent = file.name + ' · ' + size.width.toLocaleString() + ' × ' + size.height.toLocaleString();
    renderProcessed();
    el.editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    el.imageStats.textContent = error.message || 'Image import failed.';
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
}

function resetControls() {
  const el=elements();
  appState.image.threshold=128;
  appState.image.invert=false;
  appState.image.grayscale=true;
  el.thresholdSlider.value='128';
  el.thresholdValue.textContent='128';
  el.invertToggle.checked=false;
  el.grayscaleToggle.checked=true;
  renderProcessed();
}