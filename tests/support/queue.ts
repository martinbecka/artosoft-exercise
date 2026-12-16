import { expect } from '@playwright/test';
import type pg from 'pg';

// Read-only views of the queue (orders_db.change_event) and of what production received
// (production_db.received_message), used to know when processing of an order has finished.

/** Rule 4: production orders are created or cancelled within 15 s of the request. */
export const RULE_4_TIMEOUT = 15_000;

export const POLL = { timeout: RULE_4_TIMEOUT, intervals: [250] };

export type ChangeEvent = { status: 'pending' | 'sending' | 'sent' | 'expired'; message_id: string | null };
export type ReceivedMessage = { request_id: string; processed_at: Date | null; result: string | null };

/** The order's queue events, oldest first. */
export async function changeEvents(ordersDb: pg.Pool, orderId: string): Promise<ChangeEvent[]> {
  const result = await ordersDb.query<ChangeEvent>(
    'SELECT status, message_id FROM change_event WHERE entity_id = $1 ORDER BY created_at, id',
    [orderId],
  );
  return result.rows;
}

/** Every message production received that names the order, repeats included. */
export async function receivedMessages(productionDb: pg.Pool, orderId: string): Promise<ReceivedMessage[]> {
  const result = await productionDb.query<ReceivedMessage>(
    'SELECT request_id, processed_at, result FROM received_message WHERE $1 = ANY(order_ids) ORDER BY received_at',
    [orderId],
  );
  return result.rows;
}

/** Received messages with one requestId, repeats included. */
export async function receivedByRequestId(productionDb: pg.Pool, requestId: string): Promise<ReceivedMessage[]> {
  const result = await productionDb.query<ReceivedMessage>(
    'SELECT request_id, processed_at, result FROM received_message WHERE request_id = $1',
    [requestId],
  );
  return result.rows;
}

/**
 * Describes what is still unfinished for the order, or returns 'done' when:
 * every queue event of the order is `sent`, production received each of them and every
 * expected requestId, and every received message naming the order has `processed_at`.
 * `sent` alone is not enough: it means received, not planned (SPEC.md).
 */
async function processingState(
  ordersDb: pg.Pool,
  productionDb: pg.Pool,
  orderId: string,
  requestIds: string[],
): Promise<string> {
  const events = await changeEvents(ordersDb, orderId);
  const expired = events.filter((e) => e.status === 'expired');
  if (expired.length > 0) return `${expired.length} queue event(s) expired`;
  const unsent = events.filter((e) => e.status !== 'sent');
  if (unsent.length > 0) return `${unsent.length} queue event(s) not sent yet`;

  const received = await receivedMessages(productionDb, orderId);
  const receivedIds = new Set(received.map((m) => m.request_id));
  const expected = [...events.map((e) => e.message_id).filter((id): id is string => id !== null), ...requestIds];
  const missing = expected.filter((id) => !receivedIds.has(id));
  if (missing.length > 0) return `message(s) not received yet: ${missing.join(', ')}`;
  const unprocessed = received.filter((m) => m.processed_at === null);
  if (unprocessed.length > 0) return `${unprocessed.length} message(s) not processed yet`;
  return 'done';
}

/**
 * Waits until production has finished with every message about the order.
 * Only after this is a check like "nothing changed" or "nothing planned" meaningful.
 */
export async function waitUntilProcessed(
  ordersDb: pg.Pool,
  productionDb: pg.Pool,
  orderId: string,
  { requestIds = [] as string[] } = {},
): Promise<void> {
  await expect
    .poll(() => processingState(ordersDb, productionDb, orderId, requestIds), {
      ...POLL,
      message: `processing of order ${orderId} did not finish`,
    })
    .toBe('done');
}
