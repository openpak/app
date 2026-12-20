export interface PendingAttachment {
  name: string;
  size: number;
  base64: string;
  additional?: PendingAttachment[];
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

export async function readChatFiles(files: File[], forcedName?: string): Promise<PendingAttachment> {
  if (!files.length || files.length > 5) throw new Error('Choose up to five files per send.');
  const batch = await Promise.all(files.map(async (file) => {
    const name = forcedName || file.name;
    const max = IMAGE_FILENAME_RE.test(name) ? 4 * 1024 * 1024 : 1024 * 1024;
    if (name.length > 96 || !/^[a-zA-Z0-9][a-zA-Z0-9_. ()-]*\.(png|jpe?g|gif|log|txt)$/i.test(name)
      || !file.size || file.size > max) {
      throw new Error('Choose PNG, JPEG or GIF files up to 4 MiB, or TXT or LOG files up to 1 MiB, with simple filenames.');
    }
    const buffer = await file.arrayBuffer();
    if (buffer.byteLength !== file.size) throw new Error('Could not read the entire file.');
    return { name, size: buffer.byteLength, base64: arrayBufferToBase64(buffer) };
  }));
  return { ...batch[0], additional: batch.slice(1) };
}
