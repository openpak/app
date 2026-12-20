export interface PendingAttachment {
  name: string;
  size: number;
  base64: string;
}

export const IMAGE_FILENAME_RE = /\.(png|jpe?g|gif)$/i;
export const REDUNDANT_ATTACHMENT_BODY_RE = /^Attachment(?::\s*.+)?$/;
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + step)));
  }
  return btoa(chunks.join(''));
}

export function base64ToUint8Array(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}
