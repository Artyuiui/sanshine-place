import { createApp } from './app.mjs'
import { options } from './options.mjs'
const config = options()
const service = createApp(config)
const server = service.app.listen(config.port, config.host, () => {
  console.log('Sanshine Place · ' + (config.demo ? 'demo' : 'production') + ' · ' + config.port)
  void service.scheduled()
})
function shutdown() {
  server.close()
  service.close()
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
