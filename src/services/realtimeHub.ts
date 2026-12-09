import type { Request, Response } from 'express';

export type RealtimeEventType =
  | 'connected'
  | 'products_updated'
  | 'categories_updated'
  | 'orders_updated';

const clients = new Set<Response>();

export function registerRealtimeClient(req: Request, res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  clients.add(res);

  const initialPayload = JSON.stringify({
    type: 'connected',
    timestamp: new Date().toISOString(),
  });
  res.write(`data: ${initialPayload}\n\n`);

  const heartbeat = setInterval(() => {
    if (!res.writableEnded) {
      res.write(': ping\n\n');
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(res);
  });
}

export function broadcastRealtimeEvent(
  type: RealtimeEventType,
  meta?: Record<string, unknown>
): void {
  const payload = JSON.stringify({
    type,
    timestamp: new Date().toISOString(),
    ...(meta || {}),
  });
  const frame = `data: ${payload}\n\n`;

  for (const client of clients) {
    if (client.writableEnded) {
      clients.delete(client);
      continue;
    }
    try {
      client.write(frame);
    } catch {
      clients.delete(client);
    }
  }
}
