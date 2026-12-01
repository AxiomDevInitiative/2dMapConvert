export function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const allowedExtension = /\\.(png|jpe?g|webp)$/i.test(file?.name || '');\n    if (!file || (!file.type?.startsWith('image/') && !allowedExtension)) {
      reject(new Error('Please choose a valid image file.'));
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, url });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not load this image.'));
    };
    image.src = url;
  });
}

export function fitCanvasToImage(canvas, image, maxDimension = 1800) {
  const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, scale };
}