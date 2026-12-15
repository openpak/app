export function catalogue(data) {
  const games = [];
  for (const row of data.items) {
    if (
      row.kind !== 'title' ||
      !Number.isSafeInteger(row.id) ||
      row.id <= 0 ||
      typeof row.name !== 'string' ||
      !row.name.trim() ||
      typeof row.console !== 'string'
    )
      continue;
    const { id, name, console: system, art_url, verse_url } = row;
    games.push({
      id,
      name,
      console: system,
      kind: 'title',
      art_url:
        typeof art_url === 'string' &&
        /^\/(titles|static)\/[a-zA-Z0-9._/-]+(?:\?v=[a-zA-Z0-9_-]+)?$/.test(art_url) &&
        !art_url.includes('..')
          ? art_url
          : '',
      verse_url:
        typeof verse_url === 'string' &&
        /^https:\/\/verse\.openpak\.org\/communities\/\d+$/.test(verse_url)
          ? verse_url
          : '',
    });
  }
  if (!games.length) throw Error('Empty OpenPak catalogue');
  return { items: games };
}
