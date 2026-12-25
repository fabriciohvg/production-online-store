import { setTimeout as sleep } from 'node:timers/promises';
import fp from 'fastify-plugin';
import { DomainError } from '../lib/errors.ts';

const MAX_DELAY_MS = 10_000;

/** Development only: makes loading and error states easy to trigger. */
export default fp(
  async (app) => {
    const { CHAOS_LATENCY_MS, CHAOS_ERROR_RATE } = app.config;

    app.addHook('onRequest', async (request) => {
      if (!request.url.startsWith('/api/') || request.url === '/api/health') return;

      const delay = Number(request.headers['x-debug-delay'] ?? CHAOS_LATENCY_MS);
      if (delay > 0) await sleep(Math.min(delay, MAX_DELAY_MS));

      const requested = Number(request.headers['x-debug-fail']);
      if (requested >= 400 && requested <= 599) {
        throw new DomainError(requested, 'chaos', `Simulated ${requested} failure`);
      }
      if (Math.random() < CHAOS_ERROR_RATE) {
        throw new DomainError(503, 'chaos', 'Simulated random failure');
      }
    });
  },
  { name: 'chaos' },
);
