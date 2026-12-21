/* Off-main-thread thumbnail/full-image encoder. Kept as a plain public asset
   so Next's worker bundling cannot block it; the page falls back to main-thread
   canvas compression if OffscreenCanvas is unavailable. */
self.onmessage = async (event) => {
  const { id, blob, variants } = event.data || {};
  try {
    const bitmap = await createImageBitmap(blob);
    const results = [];
    for (const variant of variants || []) {
      const scale = Math.min(1, variant.maxWidth / bitmap.width);
      const canvas = new OffscreenCanvas(
        Math.max(1, Math.round(bitmap.width * scale)),
        Math.max(1, Math.round(bitmap.height * scale)),
      );
      const context = canvas.getContext('2d');
      if (!context) {
        results.push(blob);
        continue;
      }
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      results.push(await canvas.convertToBlob({ type: 'image/jpeg', quality: variant.quality }));
    }
    bitmap.close();
    self.postMessage({ id, results });
  } catch (error) {
    self.postMessage({ id, error: error && error.message ? error.message : String(error) });
  }
};
