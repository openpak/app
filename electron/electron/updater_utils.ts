function basenameOf(raw: string): string {
  const parts = raw.replace(/\\/g, '/').split('/');
  return parts[parts.length - 1] || raw;
}

const SHA256_RE = /^[a-f0-9]{64}$/i;
const ALLOWED_RELEASE_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

export function parseSemver(raw: string): [number, number, number, string] | null {
  const clean = normalizeVersion(raw);
  const match = clean.match(/^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3]), match[4] ?? ''];
}

export function isNewerVersion(candidate: string, current: string): boolean {
  const a = parseSemver(candidate);
  const b = parseSemver(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return (a[i] as number) > (b[i] as number);
  }
  if (a[3] === b[3]) return false;
  if (a[3] === '') return true;
  if (b[3] === '') return false;
  return a[3] > b[3];
}

export function isAllowedDownloadUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    return ALLOWED_RELEASE_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export interface ReleaseAssetLike {
  name: string;
  browser_download_url: string;
  digest?: string | null;
  size?: number;
}

export function selectAndroidApkAsset<T extends ReleaseAssetLike>(
  assets: T[],
  supportedAbis: readonly string[] = ['arm64-v8a', 'armeabi-v7a', 'x86_64'],
): T | null {
  const apks = assets.filter(
    (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk') && isAllowedDownloadUrl(a.browser_download_url),
  );
  if (apks.length === 0) return null;
  for (const abi of supportedAbis) {
    const token = abi.trim().toLowerCase();
    if (!token) continue;
    const match = apks.find((a) => a.name.toLowerCase().includes(token));
    if (match) return match;
  }
  const universal = apks.find((a) => {
    const n = a.name.toLowerCase();
    return n.includes('android') && !n.includes('arm64') && !n.includes('armeabi') && !n.includes('x86');
  });
  return universal ?? apks[0] ?? null;
}

export function selectIosIpaAsset<T extends ReleaseAssetLike>(assets: T[]): T | null {
  return (
    assets.find(
      (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.ipa') && isAllowedDownloadUrl(a.browser_download_url),
    ) ?? null
  );
}

export function extractWebEntryScript(html: string): string | null {
  const match = html.match(/<script[^>]+type=["']module["'][^>]+src=["']([^"']+)["']/i)
    ?? html.match(/<script[^>]+src=["']([^"']+)["'][^>]+type=["']module["']/i);
  return match ? match[1].trim() : null;
}

export function parseChecksumText(text: string, assetName: string): string | null {
  const lines = text.split(/\r?\n/);
  const baseName = basenameOf(assetName);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    // Matches "<64-hex>  <filename>" or "<64-hex> *<filename>" or standalone "<64-hex>"
    const pair = line.match(/^([a-f0-9]{64})\s+\*?(.+)$/i);
    if (pair) {
      const hash = pair[1].toLowerCase();
      const file = basenameOf(pair[2].trim());
      if (file === baseName) return hash;
    } else if (SHA256_RE.test(line) && lines.filter((l) => l.trim().length > 0).length === 1) {
      return line.toLowerCase();
    }
  }
  return null;
}
