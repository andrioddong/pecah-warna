const PREVIEW_MAX_DIMENSION = 320;

export function getPreviewStoragePath(svgStoragePath: string): string {
  return svgStoragePath
    .replace(/^traces\//, 'previews/')
    .replace(/\.svg$/i, '');
}

export async function createSvgPreview(svg: string, aspectRatio: number): Promise<Blob> {
  const ratio = Number.isFinite(aspectRatio)
    ? Math.min(20, Math.max(0.05, aspectRatio))
    : 1;
  const width = Math.max(
    16,
    Math.round(PREVIEW_MAX_DIMENSION * Math.min(1, ratio)),
  );
  const height = Math.max(
    16,
    Math.round(PREVIEW_MAX_DIMENSION * Math.min(1, 1 / ratio)),
  );
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Browser tidak dapat membuat pratinjau gambar.');
  }

  const objectUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('SVG tidak dapat dirender menjadi pratinjau.'));
      image.src = objectUrl;
    });
    context.drawImage(image, 0, 0, width, height);

    const webp = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/webp', 0.78);
    });
    if (webp?.type === 'image/webp') return webp;

    const png = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/png');
    });
    if (!png) {
      throw new Error('Browser gagal menyimpan pratinjau SVG.');
    }
    return png;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
