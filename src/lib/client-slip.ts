"use client";
import { MAX_SLIP_BYTES } from "./expense-schema";
export async function prepareImage(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("รองรับเฉพาะรูป JPG, PNG และ WebP");
  if (file.size > 15 * 1024 * 1024) throw new Error("รูปต้นฉบับต้องไม่เกิน 15 MB");
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 25000000) throw new Error("รูปมีความละเอียดสูงเกินไป กรุณาครอบเฉพาะสลิป");
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d"); if (!context) throw new Error("เบราว์เซอร์นี้ไม่รองรับการอ่านภาพ");
    context.fillStyle = "white"; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("เตรียมรูปไม่สำเร็จ")), "image/jpeg", .85));
    if (blob.size > MAX_SLIP_BYTES) throw new Error("รูปยังใหญ่เกินไป กรุณาครอบเฉพาะสลิปแล้วลองใหม่");
    return new File([blob], "slip.jpg", { type: "image/jpeg" });
  } finally { bitmap.close(); }
}
