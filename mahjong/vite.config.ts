import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// BASE_PATH setzt der GitHub-Workflow (z. B. /senioren-spiele/mahjong/).
// Ohne ihn relative Pfade, damit auch der APK-Bau (Capacitor) funktioniert.
const base = process.env.BASE_PATH ?? './';

export default defineConfig({
  base,
  define: { __BUILD__: JSON.stringify(new Date().toISOString()) },
  server: { port: 5182, strictPort: true, host: true },
  plugins: [
    VitePWA({
      // Neue Version wird im Hintergrund geladen und wartet; aktiviert wird sie
      // erst beim nächsten Start (siehe src/pwa.ts), nie mitten in einer Runde.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['apple-touch-icon.png', 'favicon-64.png'],
      manifest: {
        id: 'mahjong',
        name: 'Mahjong',
        short_name: 'Mahjong',
        description: 'Mahjong ohne Werbung, mit großen Steinen',
        lang: 'de',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#17603e',
        theme_color: '#17603e',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        cleanupOutdatedCaches: true,
        clientsClaim: false,
        skipWaiting: false,
      },
    }),
  ],
});
