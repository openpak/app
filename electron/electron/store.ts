import { app, safeStorage } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const AUTH_FILE = 'openpak-auth.bin';
const PREFS_FILE = 'openpak-prefs.json';

const MAGIC_SAFE_STORAGE = Buffer.from('OPK1', 'ascii');
const MAGIC_LOCAL_FALLBACK = Buffer.from('OPK2', 'ascii');
const MAX_PREF_KEY_LEN = 128;
const MAX_PREF_VALUE_BYTES = 32768;
const MAX_PREFS_FILE_BYTES = 262144;

function userDataDir(): string {
  const dir = app.getPath('userData');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

function authPath(): string {
  return path.join(userDataDir(), AUTH_FILE);
}

function prefsPath(): string {
  return path.join(userDataDir(), PREFS_FILE);
}

function atomicWriteFile(targetPath: string, data: Buffer | string, mode = 0o600): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tempPath = path.join(
    dir,
    `.${path.basename(targetPath)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`,
  );
  try {
    fs.writeFileSync(tempPath, data, { mode });
    fs.renameSync(tempPath, targetPath);
  } catch (err) {
    try {
      fs.unlinkSync(tempPath);
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }
}

function fallbackCipherKey(): Buffer {
  let username = 'unknown';
  try {
    username = os.userInfo().username;
  } catch {
    username = process.env.USER || process.env.USERNAME || 'unknown';
  }
  const seed = `${app.getPath('userData')}\0${os.hostname()}\0${username}`;
  return crypto.scryptSync(seed, 'openpak-community-local-fallback-v1', 32);
}

function encryptFallback(plaintext: string): Buffer {
  const key = fallbackCipherKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([MAGIC_LOCAL_FALLBACK, iv, tag, ciphertext]);
}

function decryptFallback(buf: Buffer): string | null {
  const minLen = MAGIC_LOCAL_FALLBACK.length + 12 + 16;
  if (buf.length < minLen) return null;
  const ivStart = MAGIC_LOCAL_FALLBACK.length;
  const tagStart = ivStart + 12;
  const dataStart = tagStart + 16;
  const iv = buf.subarray(ivStart, tagStart);
  const tag = buf.subarray(tagStart, dataStart);
  const ciphertext = buf.subarray(dataStart);
  try {
    const key = fallbackCipherKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

function canUseSafeStorage(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

export function getToken(): string | null {
  const file = authPath();
  if (!fs.existsSync(file)) return null;
  try {
    const raw = fs.readFileSync(file);
    if (raw.length < 4) return null;
    const magic = raw.subarray(0, 4);
    if (magic.equals(MAGIC_SAFE_STORAGE)) {
      if (!canUseSafeStorage()) return null;
      const token = safeStorage.decryptString(raw.subarray(4));
      return token || null;
    }
    if (magic.equals(MAGIC_LOCAL_FALLBACK)) {
      const token = decryptFallback(raw);
      return token || null;
    }
    return null;
  } catch {
    return null;
  }
}

export function setToken(token: string): void {
  const trimmed = token.trim();
  if (!trimmed) {
    clearToken();
    return;
  }
  let payload: Buffer;
  if (canUseSafeStorage()) {
    const encrypted = safeStorage.encryptString(trimmed);
    payload = Buffer.concat([MAGIC_SAFE_STORAGE, encrypted]);
  } else {
    payload = encryptFallback(trimmed);
  }
  atomicWriteFile(authPath(), payload, 0o600);
}

export function clearToken(): void {
  const file = authPath();
  try {
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  } catch {
    // ignore missing file or permission errors on logout cleanup
  }
}

function isValidPrefKey(key: string): boolean {
  return typeof key === 'string' && key.length > 0 && key.length <= MAX_PREF_KEY_LEN && key !== '__proto__' && key !== 'constructor' && key !== 'prototype';
}

export function readAllPrefs(): Record<string, unknown> {
  const file = prefsPath();
  if (!fs.existsSync(file)) return {};
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

export function getPref<T = unknown>(key: string): T | null {
  if (!isValidPrefKey(key)) return null;
  const all = readAllPrefs();
  if (!Object.prototype.hasOwnProperty.call(all, key)) return null;
  return all[key] as T;
}

export function setPref(key: string, value: unknown): void {
  if (!isValidPrefKey(key)) return;
  const all = readAllPrefs();
  if (value === undefined) {
    delete all[key];
  } else {
    let encoded: string;
    try {
      encoded = JSON.stringify(value);
    } catch {
      return;
    }
    if (Buffer.byteLength(encoded, 'utf8') > MAX_PREF_VALUE_BYTES) {
      throw new Error(`Preference value for "${key}" exceeds ${MAX_PREF_VALUE_BYTES} bytes`);
    }
    all[key] = value;
  }
  const serialized = JSON.stringify(all, null, 2) + '\n';
  if (Buffer.byteLength(serialized, 'utf8') > MAX_PREFS_FILE_BYTES) {
    throw new Error(`Preferences file exceeds ${MAX_PREFS_FILE_BYTES} bytes`);
  }
  atomicWriteFile(prefsPath(), serialized, 0o600);
}
