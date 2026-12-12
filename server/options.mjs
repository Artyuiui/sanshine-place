import { resolve } from 'node:path'
export function options(env = process.env) {
  const demo = env.DEMO_MODE === 'true'
  const folder = demo ? 'demo' : 'production'
  return {
    dataDir: resolve(env.DATA_DIR || 'data/' + folder),
    backupDir: resolve(env.BACKUP_DIR || 'backups/' + folder),
    demo,
    password: env.ADMIN_PASSWORD,
    secure: env.SECURE_COOKIE === 'true',
    retention: Math.min(365, Math.max(1, parseInt(env.BACKUP_DAYS) || 14)),
    port: Number(env.PORT || (demo ? 8088 : 8080)),
    host: env.LISTEN_HOST || '127.0.0.1',
  }
}
