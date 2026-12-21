import { defineConfig, type ViteDevServer, type PreviewServer } from 'vite'
import react from '@vitejs/plugin-react'
import { starterFor } from './src/core/starters.ts'
import { siteImages } from './src/landing/paintings.ts'
import wallpapers from './api/wallpapers.mjs'

function developerApi(server: ViteDevServer | PreviewServer) {
  server.middlewares.use(async (req, res, next) => {
    const path = req.url?.split('?')[0]
    // Website sizes are encoded at build time. Serve the original art in development.
    if (path?.startsWith('/site/') && 'moduleGraph' in server) {
      const painting = siteImages.find((item) => item.path === path)
      if (painting) req.url = painting.from
    }
    if (path && 'httpServer' in server && !('moduleGraph' in server)) {
      if (/^\/(?:app(?:\/|$)|s\/)/.test(path)) req.url = '/editor.html'
      else if (/^\/uses\/[a-z-]+\/?$/.test(path)) req.url = path.replace(/\/$/, '') + '.html'
    }
    const match = path?.match(/^\/templates\/([a-z-]+)\.md$/)
    if (match) {
      const item = starterFor(match[1])
      if (item) {
        res.setHeader('content-type', 'text/markdown; charset=utf-8')
        res.end(item.text)
        return
      }
    }
    if (path === '/api/wallpapers') {
      await wallpapers(req, res).catch(next)
      return
    }
    if (path === '/api/info' || path === '/api/waitlist') {
      res.setHeader('content-type', 'application/json')
      if (path === '/api/info')
        res.end(JSON.stringify({ mode: 'local', billing: 'off', version: 1 }))
      else {
        res.statusCode = 503
        res.end(
          JSON.stringify({
            error:
              'Join from mininote.imbored.fun. This local build keeps your email off the server.',
          }),
        )
      }
      return
    }
    next()
  })
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'mininote-local-api',
      configureServer: developerApi,
      configurePreviewServer: developerApi,
    },
  ],
  optimizeDeps: {
    include: [
      'convex/react',
      'convex/values',
      '@convex-dev/auth/react',
      '@convex-dev/auth/methods/username-passkey/react',
      '@convex-dev/prosemirror-sync/tiptap',
      'prosemirror-collab',
      'pdfjs-dist',
      'marked',
      'diff',
    ],
  },
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**', '**/server/data/**', '**/artifacts/**', '**/test-results/**'],
    },
  },
  build: {
    manifest: true,
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'katex', test: /[\\/]node_modules[\\/]katex[\\/]/ }] },
      },
    },
    target: ['es2022', 'safari16.4'],
    chunkSizeWarningLimit: 700,
  },
})
