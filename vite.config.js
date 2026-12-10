import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import fs from 'node:fs'
import path from 'node:path'

// Lưu tiến độ học vào file speaking/progress.json.
// - GET  /api/progress → đọc file (trả { version, updated, done })
// - POST /api/progress → ghi file (nhận { done: { "topic-01": true, ... } })
// Chạy cả với `vite dev` lẫn `vite preview`. Khi mở bản build tĩnh không có server,
// app tự fallback đọc /speaking/progress.json (snapshot) + localStorage.
function progressFilePlugin() {
  let root = process.cwd()
  const filePath = () => path.join(root, 'speaking', 'progress.json')

  const readDone = () => {
    try {
      const raw = JSON.parse(fs.readFileSync(filePath(), 'utf8'))
      if (raw && typeof raw === 'object') return raw.done && typeof raw.done === 'object' ? raw.done : raw
    } catch (e) {}
    return {}
  }

  const sendJson = (res, code, obj) => {
    res.statusCode = code
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify(obj))
  }

  const middleware = (req, res, next) => {
    if (!req.url || !req.url.split('?')[0].startsWith('/api/progress')) return next()

    if (req.method === 'GET') {
      let file = null
      try { file = JSON.parse(fs.readFileSync(filePath(), 'utf8')) } catch (e) {}
      return sendJson(res, 200, {
        version: 1,
        updated: file && file.updated ? file.updated : null,
        done: readDone()
      })
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      let body = ''
      req.on('data', (c) => {
        body += c
        if (body.length > 512 * 1024) req.destroy()
      })
      req.on('end', () => {
        let done
        try {
          const parsed = JSON.parse(body || '{}')
          done = parsed && typeof parsed === 'object' ? (parsed.done && typeof parsed.done === 'object' ? parsed.done : parsed) : {}
        } catch (e) {
          return sendJson(res, 400, { ok: false, error: 'Invalid JSON' })
        }
        try {
          fs.mkdirSync(path.dirname(filePath()), { recursive: true })
          fs.writeFileSync(filePath(), JSON.stringify({ version: 1, updated: new Date().toISOString(), done }, null, 2) + '\n')
        } catch (e) {
          return sendJson(res, 500, { ok: false, error: String(e) })
        }
        return sendJson(res, 200, { ok: true, file: path.relative(root, filePath()) })
      })
      return
    }

    res.statusCode = 405
    res.end()
  }

  return {
    name: 'progress-json-file',
    configResolved(config) { root = config.root },
    configureServer(server) { server.middlewares.use(middleware) },
    configurePreviewServer(server) { server.middlewares.use(middleware) }
  }
}

export default defineConfig({
  plugins: [vue(), progressFilePlugin()],
  build: {
    outDir: 'dist'
  }
})
