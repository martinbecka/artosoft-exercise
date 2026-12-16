import { randomUUID } from 'node:crypto';
import {
  cancelOrder,
  confirmOrder,
  createOrder,
  expectedPlan,
  getProductionOrders,
  planOf,
  sendEvent,
} from './support/api.ts';
import { expect, test } from './support/fixtures.ts';
import { changeEvents, POLL, receivedByRequestId, waitUntilProcessed } from './support/queue.ts';
import { SEED_CUSTOMERS, SEED_PRODUCTS } from './support/seed.ts';

// Flow tests from tmp/test-plan.md, based on the rules in SPEC.md (R1–R6).
// Every test creates its own orders through the API and only reads rows it created.

const { kavarna, obchod } = SEED_CUSTOMERS;
const { bread, roll, cake } = SEED_PRODUCTS;

test('T1: confirmed orders are planned per line and kept per customer (R1, R4)', async ({ request }) => {
  // Both orders use the bread, so a mix-up between customers would show.
  const orderA = await createOrder(request, kavarna.id, [
    { productId: bread.id, quantity: 3 },
    { productId: roll.id, quantity: 7 },
    { productId: cake.id, quantity: 1 },
  ]);
  const orderB = await createOrder(request, obchod.id, [
    { productId: bread.id, quantity: 11 },
    { productId: cake.id, quantity: 4 },
  ]);

  const [confirmA, confirmB] = await Promise.all([confirmOrder(request, orderA.id), confirmOrder(request, orderB.id)]);
  expect(confirmA.status()).toBe(200);
  expect(confirmB.status()).toBe(200);

  // R1 + R4: exactly one planned production order per line, with the order's own ids, within 15 s.
  await Promise.all([
    expect.poll(async () => planOf(await getProductionOrders(request, orderA.id)), POLL).toEqual(expectedPlan(orderA, 'planned')),
    expect.poll(async () => planOf(await getProductionOrders(request, orderB.id)), POLL).toEqual(expectedPlan(orderB, 'planned')),
  ]);

  // Isolation: no production order is shared between the two customers' orders.
  const idsA = (await getProductionOrders(request, orderA.id)).map((p) => p.id);
  const idsB = (await getProductionOrders(request, orderB.id)).map((p) => p.id);
  expect(idsA.filter((id) => idsB.includes(id))).toEqual([]);
});

test('T2: cancel cascades and late or replayed messages cannot revive it (R3, R4, R5, R6)', async ({
  request,
  ordersDb,
  productionDb,
}) => {
  const order = await createOrder(request, kavarna.id, [
    { productId: bread.id, quantity: 5 },
    { productId: roll.id, quantity: 20 },
  ]);
  expect((await confirmOrder(request, order.id)).status()).toBe(200);
  await expect.poll(async () => planOf(await getProductionOrders(request, order.id)), POLL).toEqual(expectedPlan(order, 'planned'));
  await waitUntilProcessed(ordersDb, productionDb, order.id);
  const plannedIds = (await getProductionOrders(request, order.id)).map((p) => p.id).sort();

  // The confirm's own message, to replay later.
  const [confirmEvent] = await changeEvents(ordersDb, order.id);
  expect(confirmEvent.message_id).not.toBeNull();
  const confirmMessageId = confirmEvent.message_id!;

  // R3 + R4: cancelling cancels all production orders within 15 s.
  expect((await cancelOrder(request, order.id)).status()).toBe(200);
  await expect.poll(async () => planOf(await getProductionOrders(request, order.id)), POLL).toEqual(expectedPlan(order, 'cancelled'));
  await waitUntilProcessed(ordersDb, productionDb, order.id);

  // R5: the confirm message arrives again. R6: a late message arrives after the cancel.
  const lateRequestId = randomUUID();
  expect((await sendEvent(request, [order.id], { requestId: confirmMessageId })).status()).toBe(202);
  expect((await sendEvent(request, [order.id], { requestId: lateRequestId })).status()).toBe(202);
  await waitUntilProcessed(ordersDb, productionDb, order.id, { requestIds: [lateRequestId] });

  // Still the same production orders, all cancelled.
  const after = await getProductionOrders(request, order.id);
  expect(planOf(after)).toEqual(expectedPlan(order, 'cancelled'));
  expect(after.map((p) => p.id).sort()).toEqual(plannedIds);
});

test('T3: duplicates never cause overproduction (R5, R1, concurrency)', async ({ request, ordersDb, productionDb }) => {
  const order = await createOrder(request, obchod.id, [
    { productId: roll.id, quantity: 40 },
    { productId: cake.id, quantity: 12 },
  ]);

  // Concurrency: 10 confirms at once, exactly one wins.
  const responses = await Promise.all(Array.from({ length: 10 }, () => confirmOrder(request, order.id)));
  const statuses = responses.map((r) => r.status()).sort();
  expect(statuses).toEqual([200, ...Array(9).fill(409)]);

  // R1: planned once, one production order per line.
  await expect.poll(async () => planOf(await getProductionOrders(request, order.id)), POLL).toEqual(expectedPlan(order, 'planned'));
  await waitUntilProcessed(ordersDb, productionDb, order.id);
  const before = await getProductionOrders(request, order.id);

  // R5: the order's real message is delivered 5 more times at once.
  const [event] = await changeEvents(ordersDb, order.id);
  const messageId = event.message_id!;
  const receivedBefore = (await receivedByRequestId(productionDb, messageId)).length;
  const repeats = await Promise.all(Array.from({ length: 5 }, () => sendEvent(request, [order.id], { requestId: messageId })));
  expect(repeats.map((r) => r.status())).toEqual(Array(5).fill(202));
  await waitUntilProcessed(ordersDb, productionDb, order.id);

  // All 5 repeats are recorded, and nothing changed.
  expect(await receivedByRequestId(productionDb, messageId)).toHaveLength(receivedBefore + 5);
  const after = await getProductionOrders(request, order.id);
  expect(after.sort((a, b) => a.id.localeCompare(b.id))).toEqual(before.sort((a, b) => a.id.localeCompare(b.id)));
});

test('T4: drafts never reach production (R2, R1, R4)', async ({ request, ordersDb, productionDb }) => {
  const order = await createOrder(request, kavarna.id, [{ productId: cake.id, quantity: 6 }]);

  // R2: even a message naming the draft must not plan it.
  const requestId = randomUUID();
  expect((await sendEvent(request, [order.id], { requestId })).status()).toBe(202);
  await waitUntilProcessed(ordersDb, productionDb, order.id, { requestIds: [requestId] });
  expect(await getProductionOrders(request, order.id)).toEqual([]);

  // R1 + R4: once confirmed, it is planned within 15 s.
  expect((await confirmOrder(request, order.id)).status()).toBe(200);
  await expect.poll(async () => planOf(await getProductionOrders(request, order.id)), POLL).toEqual(expectedPlan(order, 'planned'));

  // A confirmed order is no longer a draft.
  expect((await confirmOrder(request, order.id)).status()).toBe(409);
});

test('T5: rapid confirm then cancel ends with nothing planned (R3, R6)', async ({ request, ordersDb, productionDb }) => {
  const order = await createOrder(request, obchod.id, [
    { productId: bread.id, quantity: 2 },
    { productId: roll.id, quantity: 9 },
  ]);

  // Cancel straight after the confirm, without waiting for planning.
  expect((await confirmOrder(request, order.id)).status()).toBe(200);
  expect((await cancelOrder(request, order.id)).status()).toBe(200);

  // After every message about the order is processed, nothing may be planned:
  // either no production orders at all, or all of them cancelled.
  await waitUntilProcessed(ordersDb, productionDb, order.id);
  const productionOrders = await getProductionOrders(request, order.id);
  expect(productionOrders.filter((p) => p.status !== 'cancelled')).toEqual([]);
});

test('T6: internal events reject a missing or wrong secret', async ({ request, ordersDb, productionDb }) => {
  const order = await createOrder(request, kavarna.id, [{ productId: bread.id, quantity: 4 }]);
  expect((await confirmOrder(request, order.id)).status()).toBe(200);
  await expect.poll(async () => planOf(await getProductionOrders(request, order.id)), POLL).toEqual(expectedPlan(order, 'planned'));
  await waitUntilProcessed(ordersDb, productionDb, order.id);
  const before = await getProductionOrders(request, order.id);

  const noSecretId = randomUUID();
  const wrongSecretId = randomUUID();
  const noSecret = await sendEvent(request, [order.id], { requestId: noSecretId, secret: null });
  const wrongSecret = await sendEvent(request, [order.id], { requestId: wrongSecretId, secret: `wrong-${randomUUID()}` });

  // Rejected as a client error, never accepted.
  for (const response of [noSecret, wrongSecret]) {
    expect(response.status()).toBeGreaterThanOrEqual(400);
    expect(response.status()).toBeLessThan(500);
  }

  // Nothing recorded, nothing changed.
  expect(await receivedByRequestId(productionDb, noSecretId)).toEqual([]);
  expect(await receivedByRequestId(productionDb, wrongSecretId)).toEqual([]);
  expect(await getProductionOrders(request, order.id)).toEqual(before);
});
