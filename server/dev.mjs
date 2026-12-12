import { createServer } from 'vite'
import { createApp } from './app.mjs'
import { options } from './options.mjs'
const config = options({
  DEMO_MODE: 'true',
  PORT: '5173',
  DATA_DIR: 'data/dev',
  BACKUP_DIR: 'backups/dev',
})
const service = createApp({ ...config, dev: true })
const server = service.app.listen(config.port, config.host)
const vite = await createServer({ server: { middlewareMode: true, hmr: { server } } })
service.app.use(vite.middlewares)
await service.scheduled()
console.log('Demo → http://127.0.0.1:5173')
