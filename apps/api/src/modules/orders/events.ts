import type { OrderStatus, OrderStatusEvent } from '@shop/contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { findEventsAfter } from './repository.ts';

const HEARTBEAT_MS = 15_000;
const FINAL: OrderStatus[] = ['delivered', 'cancelled'];

/** Streams status changes until the order is final, the client leaves or the server stops. */
export function streamOrderEvents(
  app: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
  orderId: string,
  openStreams: Set<() => void>,
): void {
  let lastId = Number(request.headers['last-event-id']);
  if (!Number.isSafeInteger(lastId) || lastId < 0) lastId = 0;

  reply.hijack();
  const { raw } = reply;
  raw.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  raw.write('retry: 2000\n\n');

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    unsubscribe();
    openStreams.delete(close);
    raw.end();
  };

  // Only one read runs at a time. A wake-up during a read asks for one more afterwards.
  let reading = false;
  let again = false;
  const flush = async () => {
    if (reading) {
      again = true;
      return;
    }
    reading = true;
    try {
      do {
        again = false;
        for (const event of await findEventsAfter(app.db, orderId, lastId)) {
          if (closed) return;
          const data: OrderStatusEvent = {
            orderId,
            status: event.status,
            at: event.created_at.toISOString(),
          };
          raw.write(`id: ${event.id}\nevent: status\ndata: ${JSON.stringify(data)}\n\n`);
          lastId = event.id;
          if (FINAL.includes(event.status)) return close();
        }
      } while (again && !closed);
    } catch (err) {
      // Ending the response makes EventSource reconnect and resume from Last-Event-ID.
      request.log.error({ err }, 'order event stream failed');
      close();
    } finally {
      reading = false;
    }
  };

  // Subscribe before the first read, so nothing falls between the two.
  const unsubscribe = app.orderEvents.subscribe(orderId, () => void flush());
  const heartbeat = setInterval(() => raw.write(': heartbeat\n\n'), HEARTBEAT_MS);
  openStreams.add(close);
  raw.on('close', close);
  raw.on('error', close);
  void flush();
}
