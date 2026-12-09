// vite.config.js
import { Readable } from 'node:stream';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from '@unplugin-pwa/vite';

const OFFLINE_HOST = /(^|\.)(kugou\.com|kgimg\.com|kugou\.net|kgidc\.cn|alicdn\.com|aliyuncs\.com|myqcloud\.com|akamaized\.net|bsccdn\.net)$/i;

const readRequestBody = (req) => new Promise((resolve) => {
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  req.on('error', () => resolve(''));
});

const offlineAudioProxy = () => ({
  name: 'offline-audio-proxy',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      try {
        const requestUrl = req.url || '';
        if (!requestUrl.startsWith('/api/media/offline') && !requestUrl.startsWith('/media/offline')) {
          next();
          return;
        }
        let raw = new URL(requestUrl, 'http://127.0.0.1').searchParams.get('url') || '';
        if (!raw && req.method === 'POST') {
          try {
            raw = JSON.parse(await readRequestBody(req) || '{}').url || '';
          } catch (_error) {
            raw = '';
          }
        }
        const target = new URL(raw);
        if (!['http:', 'https:'].includes(target.protocol) || !OFFLINE_HOST.test(target.hostname)) {
          res.statusCode = 403;
          res.end();
          return;
        }
        const upstream = await fetch(target.href, {
          headers: {
            'User-Agent': req.headers['user-agent'] || 'Mozilla/5.0',
            Referer: 'https://www.kugou.com/',
            Origin: 'https://www.kugou.com',
            Accept: '*/*'
          }
        });
        if (!upstream.ok || !upstream.body) {
          res.statusCode = upstream.status || 502;
          res.end();
          return;
        }
        res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
        const length = upstream.headers.get('content-length');
        if (length) res.setHeader('Content-Length', length);
        res.setHeader('Cache-Control', 'no-store');
        Readable.fromWeb(upstream.body).pipe(res);
      } catch (_error) {
        if (!res.headersSent) {
          res.statusCode = 502;
          res.end();
        }
      }
    });
  }
});

export default defineConfig({
  plugins: [
    vue(),
    offlineAudioProxy(),
    VitePWA({
      registerType: 'autoUpdate',
      devOptions: {
        enabled: true,
        suppressWarnings: true,
        suppressErrors: true,
        logLevel: 'silent',
        type: 'module'
      },
      swType: 'module',
      generateSW: {
        // 缓存策略配置
        runtimeCaching: [
          {
            urlPattern: /\/(?:api\/)?media\/offline/i,
            handler: 'NetworkOnly'
          },
          {
            // 匹配所有API请求
            urlPattern: /^\/api\/.*$/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-cache',
              expiration: {
                maxEntries: 100,
                maxAgeSeconds: 60 * 60 * 24 * 1
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            // 匹配所有静态资源
            urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp|js|css|woff2)$/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'assets-cache',
              expiration: {
                maxEntries: 100,
                maxAgeSeconds: 60 * 60 * 24 * 7
              }
            }
          },
          {
            // 匹配导航请求（HTML）
            urlPattern: /\/$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'html-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 // 1天
              }
            }
          }
        ]
      },
      manifest: {
        name: 'MoeKoe 萌音',
        short_name: 'MoeKoe',
        description: '一个高颜值的kugou第三方播放器',
        theme_color: '#FFF0F5',
        background_color: '#FFF0F5',
        display: 'standalone',
        start_url: '/',
        display_override: [
          "window-controls-overlay",
          "standalone",
          "minimal-ui",
          "browser"
        ],
        icons: [
          {
            src: './assets/images/logo.png',
            sizes: '256x256',
            type: 'image/png'
          }
        ]
      }
    })
  ],
  clearScreen: false, // prevent vite from clearing api log
  define: {
    __VERSION__: JSON.stringify(process.env.npm_package_version)
  },
  base: '',
  server: {
    host: true,
    port: 8080, // 将开发服务器端口设置为8080，确保与其他服务兼容
  },
  resolve: {
    alias: {
      '@': '/src', // 设置路径别名
    },
  }
});