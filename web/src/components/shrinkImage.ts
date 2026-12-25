const MAX_WIDTH = 900;
const MAX_HEIGHT = 2000;
const JPEG_QUALITY = 0.85;

/** Makes a screenshot small enough to send quickly, and strips hidden details such as location. */
export async function shrinkImage(file: File): Promise<string> {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, MAX_WIDTH / picture.width, MAX_HEIGHT / picture.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Ye photo nahi khul paayi.");
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
}
