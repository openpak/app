import { describe, expect, it } from 'vitest';
import { resolveLobbyTheme } from '../styles/lobbyThemes';

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

describe('resolveLobbyTheme', () => {
  it('matches curated OpenPak franchises and titles', () => {
    const cases = [
      { title: 'Mario Kart 8 Deluxe', id: 'mario-kart', pattern: 'checkers' },
      { title: 'Mario Kart Wii', id: 'mario-kart', pattern: 'checkers' },
      { title: 'Splatoon 3', id: 'splatoon', pattern: 'splatter' },
      { title: 'Super Smash Bros. Ultimate', id: 'smash', pattern: 'slash' },
      { title: 'Animal Crossing: New Horizons', id: 'animal-crossing', pattern: 'leaves' },
      { title: 'Minecraft', id: 'minecraft', pattern: 'voxels' },
      { title: 'Pokémon Scarlet', id: 'pokemon', pattern: 'rings' },
      { title: 'Pokémon Violet', id: 'pokemon', pattern: 'rings' },
      { title: 'Pokemon Sword', id: 'pokemon', pattern: 'rings' },
      { title: 'Pokémon Legends: Arceus', id: 'pokemon', pattern: 'rings' },
      { title: 'Pokémon Brilliant Diamond', id: 'pokemon', pattern: 'rings' },
      { title: 'Monster Hunter Generations Ultimate', id: 'monster-hunter', pattern: 'slash' },
      { title: 'Mario Party Superstars', id: 'mario-party', pattern: 'stars' },
      { title: 'Super Mario Maker 2', id: 'super-mario', pattern: 'blocks' },
      { title: 'Mario Tennis Aces', id: 'mario-sports', pattern: 'stripes' },
      { title: 'Mario Golf: Super Rush', id: 'mario-sports', pattern: 'stripes' },
      { title: 'Mario Strikers: Battle League', id: 'mario-sports', pattern: 'stripes' },
      { title: 'PICO PARK', id: 'pico-park', pattern: 'blocks' },
      { title: 'Human: Fall Flat', id: 'human-fall-flat', pattern: 'clouds' },
      { title: 'Cuphead', id: 'cuphead', pattern: 'halftone' },
      { title: 'The Legend of Zelda: Tears of the Kingdom', id: 'zelda', pattern: 'stars' },
      { title: 'Kirby and the Forgotten Land', id: 'kirby', pattern: 'clouds' },
      { title: "Luigi's Mansion 3", id: 'luigis-mansion', pattern: 'waves' },
      { title: 'ARMS', id: 'arms', pattern: 'stripes' },
      { title: 'Tetris 99', id: 'tetris-puyo', pattern: 'blocks' },
      { title: 'Puyo Puyo Tetris 2', id: 'tetris-puyo', pattern: 'blocks' },
      { title: 'PAC-MAN 99', id: 'pac-man', pattern: 'halftone' },
      { title: 'Fall Guys', id: 'fall-guys', pattern: 'clouds' },
      { title: 'Among Us', id: 'among-us', pattern: 'stars' },
      { title: 'Rocket League', id: 'rocket-league', pattern: 'stripes' },
      { title: 'Terraria', id: 'terraria', pattern: 'voxels' },
      { title: 'Stardew Valley', id: 'stardew-valley', pattern: 'leaves' },
      { title: 'Sonic Frontiers', id: 'sonic', pattern: 'rings' },
      { title: 'Call of Duty: Black Ops II', id: 'tactical-fps', pattern: 'grid' },
      { title: 'Halo 3', id: 'tactical-fps', pattern: 'grid' },
      { title: 'YouTube', id: 'youtube', pattern: 'waves' },
    ] as const;

    for (const tc of cases) {
      const theme = resolveLobbyTheme({ title: tc.title, console: 'Switch', network: 'switch' });
      expect(theme.id).toBe(tc.id);
      expect(theme.pattern).toBe(tc.pattern);
      expect(theme.primary).toMatch(HEX_COLOR_RE);
      expect(theme.secondary).toMatch(HEX_COLOR_RE);
    }
  });

  it('matches known title IDs across titleId, titleIds, and raw hex titles', () => {
    expect(resolveLobbyTheme({ title: '0100152000022000', network: 'switch' }).id).toBe('mario-kart');
    expect(resolveLobbyTheme({ title: '0100c2500fc20000', network: 'switch' }).id).toBe('splatoon');
    expect(
      resolveLobbyTheme({
        title: 'Custom Label',
        titleId: '05003a400c3da000',
        network: 'switch',
      }).id,
    ).toBe('youtube');
    expect(
      resolveLobbyTheme({
        title: 'Media Player',
        titleIds: ['01003A400C3DA000', '05003A400C3DA000'],
        network: 'switch',
      }).id,
    ).toBe('youtube');
  });

  it('falls back deterministically with console-family palettes for unlisted titles', () => {
    const first = resolveLobbyTheme({
      title: '01003b3f305ea000',
      titleId: '01003b3f305ea000',
      console: 'Switch',
      network: 'switch',
    });
    const second = resolveLobbyTheme({
      title: '01003b3f305ea000',
      titleId: '01003b3f305ea000',
      console: 'Switch',
      network: 'switch',
    });

    expect(first).toEqual(second);
    expect(first.id).toBe('fallback-switch');
    expect(first.primary).toMatch(HEX_COLOR_RE);
    expect(first.secondary).toMatch(HEX_COLOR_RE);
    expect(first.pattern).not.toBe('none');

    const consoleCases = [
      { network: 'wiiu', console: 'Wii U', expectedId: 'fallback-wiiu' },
      { network: '3ds', console: '3DS', expectedId: 'fallback-3ds' },
      { network: 'wii', console: 'Wii', expectedId: 'fallback-wii' },
      { network: 'ds', console: 'DS', expectedId: 'fallback-ds' },
      { network: 'ps3', console: 'PS3', expectedId: 'fallback-ps3' },
      { network: 'ps4', console: 'PS4', expectedId: 'fallback-ps4' },
      { network: 'xbox', console: 'Xbox', expectedId: 'fallback-xbox' },
      { network: 'x360', console: 'Xbox 360', expectedId: 'fallback-xbox360' },
    ];

    for (const c of consoleCases) {
      const resolved = resolveLobbyTheme({
        title: 'Unlisted Homebrew App',
        console: c.console,
        network: c.network,
      });
      expect(resolved.id).toBe(c.expectedId);
      expect(resolved.primary).toMatch(HEX_COLOR_RE);
      expect(resolved.secondary).toMatch(HEX_COLOR_RE);
      expect(resolved.pattern).not.toBe('none');
    }
  });
});
