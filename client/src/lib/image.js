// Shrink a chosen photo in the browser before upload.
// Camera and phone photos are often 3–10 MB; the server accepts at most 2 MB
// and 20 megapixels, and only keeps a small reference image anyway.

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const MAX_EDGE = 1600; // longest side in pixels after resizing

export async function prepareImage(file) {
  if (!file.type.startsWith("image/"))
    throw new Error("Choose an image file (JPG, PNG or WebP).");
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(
      "This image type can't be read by the browser (for example RAW or HEIC). Export it as JPG and try again.",
    );
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  for (const quality of [0.85, 0.7, 0.55]) {
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/webp", quality),
    );
    if (blob && blob.size <= MAX_UPLOAD_BYTES) {
      const name = file.name.replace(/\.[^.]+$/, "") + ".webp";
      return new File([blob], name, { type: "image/webp" });
    }
  }
  throw new Error(
    "The image is still too large after resizing. Try a smaller image.",
  );
}

// Human-readable photo size (KB / MB), decimal like the rest of the app.
export const fileSize = (n) =>
  n >= 1e6
    ? (n / 1e6).toFixed(1) + " MB"
    : Math.max(1, Math.round(n / 1e3)) + " KB";
