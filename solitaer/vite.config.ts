import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// BASE_PATH setzt der GitHub-Workflow (z. B. /senioren-spiele/solitaer/).
// Ohne ihn relative Pfade, damit auch der APK-Bau (Capacitor) funktioniert.
const base = process.env.BASE_PATH ?? './';

export default defineConfig({
  base,
  define: { __BUILD__: JSON.stringify(new Date().toISOString()) },
  server: { port: 5181, strictPort: true, host: true },
  plugins: [
    VitePWA({
      // Neue Version wird im Hintergrund geladen und wartet; aktiviert wird sie
      // erst beim nächsten Start (siehe src/pwa.ts), nie mitten in einer Runde.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['apple-touch-icon.png', 'favicon-64.png'],
      manifest: {
        id: 'solitaer',
        name: 'Solitär',
        short_name: 'Solitär',
        description: 'Patience ohne Werbung, mit großen Karten',
        lang: 'de',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0b5d2e',
        theme_color: '#0b5d2e',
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
