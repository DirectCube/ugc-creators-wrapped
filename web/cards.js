// Turns slides into 1080×1920 PNG cards in the browser (html-to-image), and zips several (fflate).

const TRANSPARENT_PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
let fontCss = null;

function lib() {
  if (!window.htmlToImage) throw new Error('Image library not loaded yet. Try again in a second.');
  return window.htmlToImage;
}

export async function slideToBlob(el) {
  const api = lib();
  // Draw the 9:16 slide straight onto a 1080×1920 canvas (story-sized for Instagram/Discord).
  const options = {
    pixelRatio: 1,
    canvasWidth: 1080,
    canvasHeight: 1920,
    imagePlaceholder: TRANSPARENT_PX,
    cacheBust: false,
    filter: (node) => !(node.classList && (node.classList.contains('no-capture') || node.classList.contains('ui'))),
  };
  if (fontCss === null) {
    try {
      fontCss = await api.getFontEmbedCSS(el, options);
    } catch {
      fontCss = '';
    }
  }
  const blob = await api.toBlob(el, { ...options, fontEmbedCSS: fontCss || undefined });
  if (!blob) throw new Error('Could not render the card.');
  return blob;
}

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function zipBlobs(files) {
  if (!window.fflate) throw new Error('Zip library not loaded yet. Try again in a second.');
  const entries = {};
  for (const { name, blob } of files) entries[name] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
  const zipped = window.fflate.zipSync(entries);
  return new Blob([zipped], { type: 'application/zip' });
}

export const safeName = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'wrapped';
