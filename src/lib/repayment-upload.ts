import "server-only";
import sharp from "sharp";
import { MAX_SLIP_BYTES, MAX_UPLOAD_BYTES } from "./expense-schema";
export class RepaymentUploadError extends Error { constructor(message: string, public status = 400) { super(message); } }
export async function repaymentForm(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  if (!type.startsWith("multipart/form-data;")) throw new RepaymentUploadError("รูปแบบข้อมูลไม่ถูกต้อง", 415);
  if (Number(request.headers.get("content-length")) > MAX_UPLOAD_BYTES) throw new RepaymentUploadError("ไฟล์ใหญ่เกินไป", 413);
  const reader = request.body?.getReader(); if (!reader) throw new RepaymentUploadError("ไม่พบข้อมูล");
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > MAX_UPLOAD_BYTES) { await reader.cancel(); throw new RepaymentUploadError("ไฟล์ใหญ่เกินไป", 413); } chunks.push(value); }
  try { return await new Response(Buffer.concat(chunks), { headers: { "Content-Type": type } }).formData(); } catch { throw new RepaymentUploadError("อ่านข้อมูลอัปโหลดไม่สำเร็จ"); }
}
export async function repaymentImage(file: FormDataEntryValue | null, required: boolean) {
  if (!(file instanceof File) || !file.size) { if (required) throw new RepaymentUploadError("กรุณาแนบสลิปโอนเงิน"); return null; }
  if (file.size > MAX_SLIP_BYTES) throw new RepaymentUploadError("สลิปต้องไม่เกิน 2 MB หลังย่อภาพ", 413);
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new RepaymentUploadError("รองรับ JPG, PNG หรือ WebP เท่านั้น", 415);
  try {
    const input = Buffer.from(await file.arrayBuffer()), metadata = await sharp(input, { limitInputPixels: 25000000 }).metadata();
    if (!["jpeg", "png", "webp"].includes(metadata.format ?? "") || (metadata.pages ?? 1) > 1) throw new Error();
    const image = await sharp(input, { limitInputPixels: 25000000 }).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).flatten({ background: "white" }).jpeg({ quality: 85 }).toBuffer();
    if (image.length > 1048576) throw new RepaymentUploadError("รูปมีรายละเอียดมากเกินไป กรุณาครอบเฉพาะสลิป", 413);
    return image;
  } catch (error) { if (error instanceof RepaymentUploadError) throw error; throw new RepaymentUploadError("ไฟล์นี้ไม่ใช่รูปภาพที่รองรับ"); }
}
