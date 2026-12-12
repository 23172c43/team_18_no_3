// Read the copied app config, keeping optimized dependencies in the private copy.
import { createServer } from 'vite';
const server = await createServer({ cacheDir: process.env.CRM_AUDIT_CACHE, server: {
  host: '127.0.0.1', port: Number(process.env.CRM_AUDIT_PORT), strictPort: true,
} });
await server.listen();
server.printUrls();
