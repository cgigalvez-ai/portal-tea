/** Native module is installed for the deployment host, never shipped to browsers. */
export const canvasImport = () => import('@napi-rs/canvas');
export async function checkPdfRuntime(load = canvasImport) {
  try {
    const { createCanvas } = await load();
    const canvas = createCanvas(2, 2);
    canvas.getContext('2d').fillRect(0, 0, 1, 1);
    const bytes = await canvas.encode('png');
    if (!bytes.length) throw new Error('EMPTY_IMAGE');
    return { available: true };
  } catch {
    return { available: false, code: 'PROCESSING_DEPENDENCY_UNAVAILABLE' };
  }
}
