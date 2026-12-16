import { randomUUID } from 'node:crypto';
import { type APIRequestContext, type APIResponse, expect } from '@playwright/test';
import { INTERNAL_SECRET, PRODUCTION_URL } from './env.ts';

// Thin wrappers around the HTTP APIs described in SPEC.md.

export type OrderStatus = 'draft' | 'confirmed' | 'cancelled';
export type OrderItem = { id: string; productId: string; quantity: number };
export type Order = { id: string; customerId: string; status: OrderStatus; deliveryDate: string; items: OrderItem[] };

export type ProductionOrderStatus = 'planned' | 'cancelled';
export type ProductionOrder = {
  id: string;
  orderId: string;
  orderItemId: string;
  productId: string;
  quantity: number;
  status: ProductionOrderStatus;
};

/** A delivery date a few days ahead, as "YYYY-MM-DD". */
export function futureDate(days = 3): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Creates a draft order through the API and checks the 201. */
export async function createOrder(
  request: APIRequestContext,
  customerId: string,
  items: { productId: string; quantity: number }[],
): Promise<Order> {
  const response = await request.post('/orders', { data: { customerId, deliveryDate: futureDate(), items } });
  expect(response.status(), await response.text()).toBe(201);
  const order = (await response.json()) as Order;
  expect(order.status).toBe('draft');
  return order;
}

export function confirmOrder(request: APIRequestContext, orderId: string): Promise<APIResponse> {
  return request.post(`/orders/${orderId}/confirm`);
}

export function cancelOrder(request: APIRequestContext, orderId: string): Promise<APIResponse> {
  return request.post(`/orders/${orderId}/cancel`);
}

export async function getProductionOrders(request: APIRequestContext, orderId: string): Promise<ProductionOrder[]> {
  const response = await request.get(`${PRODUCTION_URL}/production-orders`, { params: { orderId } });
  expect(response.status()).toBe(200);
  return (await response.json()) as ProductionOrder[];
}

/**
 * Sends a message to production directly, as the dispatcher does.
 * `secret: null` leaves the x-internal-secret header out.
 */
export function sendEvent(
  request: APIRequestContext,
  orderIds: string[],
  { requestId = randomUUID(), secret = INTERNAL_SECRET }: { requestId?: string; secret?: string | null } = {},
): Promise<APIResponse> {
  const headers: Record<string, string> = secret === null ? {} : { 'x-internal-secret': secret };
  return request.post(`${PRODUCTION_URL}/internal/events`, {
    headers,
    data: { requestId, items: orderIds.map((id) => ({ id })) },
  });
}

type PlanLine = Omit<ProductionOrder, 'id'>;

const byOrderItem = (a: PlanLine, b: PlanLine) => a.orderItemId.localeCompare(b.orderItemId);

/** What rule 1 expects: one production order per order line, same product and quantity. */
export function expectedPlan(order: Order, status: ProductionOrderStatus): PlanLine[] {
  return order.items
    .map((item) => ({ orderId: order.id, orderItemId: item.id, productId: item.productId, quantity: item.quantity, status }))
    .sort(byOrderItem);
}

/** Production orders without their own ids, sorted, so they can be compared with expectedPlan. */
export function planOf(productionOrders: ProductionOrder[]): PlanLine[] {
  return productionOrders
    .map(({ orderId, orderItemId, productId, quantity, status }) => ({ orderId, orderItemId, productId, quantity, status }))
    .sort(byOrderItem);
}
