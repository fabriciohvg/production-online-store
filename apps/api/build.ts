import { build } from 'esbuild';

// Our own code, contracts included, becomes plain JavaScript. npm packages stay in node_modules.
await build({
  entryPoints: { server: 'src/server.ts', worker: 'src/worker.ts', migrate: 'src/db/migrate.ts' },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node26',
  format: 'esm',
  sourcemap: true,
  packages: 'external',
  alias: { '@shop/contracts': '../../packages/contracts/src/index.ts' },
});
