const feed = 'https://staff.openpak.org/api/v1/mobile/app';

export async function mainUpdate(installed: string) {
  const response = await fetch(feed, { cache: 'no-store', redirect: 'error', credentials: 'omit' });
  if (!response.ok) throw new Error('Update service unavailable.');
  const { build, sha256 } = await response.json();
  if (!Number.isSafeInteger(build) || build <= 0 || !/^\d+$/.test(installed) ||
      typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) {
    throw new Error('Invalid update metadata.');
  }
  if (build <= Number(installed)) return null;
  return { url: feed + '/apk', fileName: 'openpak-main.apk', version: 'build ' + build, sha256 };
}
