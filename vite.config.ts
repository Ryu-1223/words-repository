import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    // PWA 化: ホーム画面への追加とオフライン動作を可能にする
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'マイ単語帳',
        short_name: '単語帳',
        description: '授業や自習で出会った英単語を集めて覚える、自分だけの単語帳',
        lang: 'ja',
        display: 'standalone',
        start_url: '/',
        background_color: '#f6f1e7',
        theme_color: '#f6f1e7',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // 辞書 JSON は大きいので事前キャッシュせず、使った頭文字の分だけ保存する
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        navigateFallbackDenylist: [/^\/api\//], // API は Service Worker で横取りしない
        importScripts: ['push-sw.js'], // 復習の通知を表示する処理
        runtimeCaching: [
          {
            urlPattern: /\/dict\/.*\.json$/,
            handler: 'CacheFirst',
            // 辞書を作り直したらキャッシュ名の番号を上げる(古いキャッシュは src/main.tsx で消す)
            options: { cacheName: 'dict-v3', expiration: { maxEntries: 40 } },
          },
          {
            urlPattern: /\/ex\/.*\.json$/,
            handler: 'CacheFirst',
            options: { cacheName: 'examples-v3', expiration: { maxEntries: 300 } },
          },
        ],
      },
    }),
  ],
});
