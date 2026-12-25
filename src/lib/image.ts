const MAX_SIDE = 1600;
const MAX_BYTES = 2 * 1024 * 1024; // server không nhận ảnh lớn hơn

/** Thu nhỏ ảnh và đổi sang JPEG, nền trong suốt thành trắng. */
export async function toJpeg(file: Blob) {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  for (const quality of [0.85, 0.7, 0.5, 0.3]) {
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (jpeg && jpeg.size <= MAX_BYTES) return jpeg;
  }
  throw new Error("the picture is too large");
}
