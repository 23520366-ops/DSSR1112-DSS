import { defineConfig } from '@playwright/test'
import path from 'node:path'
import os from 'node:os'

const backend = path.resolve(import.meta.dirname, '../backend')
const py = path.resolve(import.meta.dirname, '../.venv/Scripts/python.exe')
const db = path.join(os.tmpdir(), 'dss_e2e.db')

export default defineConfig({
  testDir: '.',
  timeout: 90_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:8001', viewport: { width: 1440, height: 900 }, acceptDownloads: true },
  webServer: {
    // dùng CSDL riêng cho test để không đụng dữ liệu đang dùng
    command: `node -e "require('fs').rmSync(process.argv[1],{force:true})" "${db}" && "${py}" -m uvicorn dss.api:app --host 127.0.0.1 --port 8001`,
    cwd: backend,
    url: 'http://127.0.0.1:8001/api/health',
    env: { DSS_DB: db },
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
