// Temporary test server configuration: production vite.config.js stays unchanged.
import { createServer } from 'vite';

const target = process.env.CRM_REAL_PHP;
if (!target) throw new Error('Use run_real.py');
const server = await createServer({ cacheDir: process.env.CRM_AUDIT_CACHE, server: {
  host: '127.0.0.1', port: Number(process.env.CRM_VITE_PORT), strictPort: true,
  proxy: { '/api': { target, changeOrigin: true }, '/web': { target, changeOrigin: true } },
} });
await server.listen();
server.printUrls();
