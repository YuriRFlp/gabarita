import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from './manifest';

/** Width and height from the PNG header (IHDR). */
function pngSize(path: string): string {
  const header = readFileSync(join('public', path));
  return `${header.readUInt32BE(16)}x${header.readUInt32BE(20)}`;
}

describe('web app manifest (CA-1)', () => {
  it('declares how the app is installed, with the colors of the light theme', () => {
    expect(manifest()).toMatchObject({
      name: 'Gabarita',
      short_name: 'Gabarita',
      start_url: '/review',
      scope: '/',
      display: 'standalone',
      lang: 'pt-BR',
      theme_color: '#22309a',
      background_color: '#fcfcfa',
    });
  });

  it('ships the three icons with the declared sizes', () => {
    const icons = manifest().icons ?? [];

    expect(icons.map((icon) => [icon.sizes, icon.purpose])).toEqual([
      ['192x192', undefined],
      ['512x512', undefined],
      ['512x512', 'maskable'],
    ]);
    for (const icon of icons) expect(pngSize(icon.src)).toBe(icon.sizes);
  });
});
