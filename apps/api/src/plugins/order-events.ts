import fp from 'fastify-plugin';
import pg from 'pg';

export const ORDER_CHANNEL = 'order_events';
const RECONNECT_MS = 1000;

export interface OrderEvents {
  /** Calls `wake` whenever the order may have new events. Returns the unsubscribe function. */
  subscribe(orderId: string, wake: () => void): () => void;
}

declare module 'fastify' {
  interface FastifyInstance {
    orderEvents: OrderEvents;
  }
}

/**
 * One LISTEN connection per API process, shared by every open SSE response.
 * A notification only says "look again"; the events themselves are read from order_events.
 * That is why a lost connection loses nothing: after reconnecting, everybody looks again.
 */
export default fp(
  async (app) => {
    const subscribers = new Map<string, Set<() => void>>();
    let client: pg.Client | null = null;
    let timer: NodeJS.Timeout | undefined;
    let closed = false;

    const scheduleReconnect = (err: unknown) => {
      if (closed || timer) return;
      app.log.warn({ err }, 'LISTEN connection lost, reconnecting');
      timer = setTimeout(() => {
        timer = undefined;
        void connect();
      }, RECONNECT_MS);
    };

    const connect = async () => {
      const next = new pg.Client({ connectionString: app.config.DATABASE_URL, keepAlive: true });
      client = next;
      next.on('error', scheduleReconnect);
      next.on('end', () => scheduleReconnect(undefined));
      next.on('notification', ({ payload }) => {
        for (const wake of subscribers.get(payload ?? '') ?? []) wake();
      });
      try {
        await next.connect();
        await next.query(`listen ${ORDER_CHANNEL}`);
        for (const wakes of subscribers.values()) for (const wake of wakes) wake();
      } catch (err) {
        await next.end().catch(() => undefined);
        scheduleReconnect(err);
      }
    };

    app.decorate('orderEvents', {
      subscribe(orderId, wake) {
        const wakes = subscribers.get(orderId) ?? new Set();
        subscribers.set(orderId, wakes.add(wake));
        return () => {
          wakes.delete(wake);
          if (wakes.size === 0 && subscribers.get(orderId) === wakes) subscribers.delete(orderId);
        };
      },
    } satisfies OrderEvents);

    app.addHook('onReady', connect);
    app.addHook('onClose', async () => {
      closed = true;
      clearTimeout(timer);
      await client?.end().catch(() => undefined);
    });
  },
  { name: 'order-events' },
);
