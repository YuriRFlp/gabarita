import type { MetadataRoute } from 'next';
import { themeColor } from './theme-colors';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Gabarita',
    short_name: 'Gabarita',
    description: 'Plataforma de estudos para concursos de TI em tribunais.',
    lang: 'pt-BR',
    start_url: '/review',
    scope: '/',
    display: 'standalone',
    theme_color: themeColor('ink', 'light'),
    background_color: themeColor('paper', 'light'),
    icons: [
      { src: '/brand/gabarita-app-icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/brand/gabarita-app-icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/brand/gabarita-app-icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
