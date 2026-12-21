/// <reference types="node" />
import { IncomingMessage, ServerResponse } from 'http';

declare class DrWeedy {
  constructor(key: string, options?: { baseUrl?: string; timeout?: number; verifyTls?: boolean });
  embed(params: DrWeedy.SessionParams): Promise<string>;
  createSession(params: DrWeedy.SessionParams): Promise<DrWeedy.Session>;
  getOrder(id: string): Promise<DrWeedy.Order>;
  getRecommendation(id: string): Promise<Buffer>;
  findOrders(filter?: { customer_ref?: string; order_ref?: string; limit?: number; after?: string }): Promise<{ orders: DrWeedy.Order[]; has_more: boolean }>;
  locations(): Promise<DrWeedy.Location[]>;
  ping(): Promise<{ ok: true; mode: DrWeedy.Mode; partner: string; shop: { id: number; name: string }; live_paused: boolean; domains: string[]; webhook: DrWeedy.Webhook | null }>;
  connectWebhook(url: string): Promise<DrWeedy.Webhook>;
  getWebhook(): Promise<DrWeedy.Webhook | null>;
  testWebhook(): Promise<{ ok: boolean; checks: { name: string; ok: boolean; message: string }[] }>;
  disconnectWebhook(): Promise<void>;
  webhookHandler(handler: (event: DrWeedy.OrderEvent | DrWeedy.SessionEvent) => void | Promise<void>): (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  parseWebhook(body: string | Buffer, signature: string): DrWeedy.OrderEvent | DrWeedy.SessionEvent | DrWeedy.TestEvent;
}

declare namespace DrWeedy {
  type Mode = 'test' | 'live';
  type Status = 'awaiting_payment' | 'paid' | 'manager_review' | 'doctor_review' | 'approved' | 'denied' | 'completed' | 'cancelled';

  interface SessionParams {
    customer_ref: string;
    order_ref?: string;
    location?: number | string;
    state?: string;
    customer?: { first_name?: string; last_name?: string; email?: string; phone?: string; date_of_birth?: string };
    /** Your pages the customer goes to: after the payment, after a cancel on the form, after leaving the payment. */
    success_url?: string;
    cancel_url?: string;
    payment_cancel_url?: string;
  }
  interface Session {
    id: string; url: string; embed_url: string; expires_at: string; mode: Mode; location: number; state: string; price: string; order_id: string | null;
  }
  interface Order {
    id: string; mode: Mode; status: Status; paid: boolean; amount: string; currency: 'USD'; customer_ref: string;
    order_ref: string | null; location: number; created_at: string; paid_at: string | null; recommendation_ready_at: string | null; updated_at: string;
  }
  interface Location {
    id: number; name: string; kind: 'store' | 'website'; forms: { state: string; state_name: string; price: string }[];
  }
  interface Webhook { url: string; verified_at: string; last_error: string | null }
  interface OrderEvent {
    id: string; type: 'order.created' | 'order.paid' | 'order.status_changed' | 'order.payment_declined' | 'order.recommendation_ready'; mode: Mode; created_at: string;
    order: Order; previous_status?: Status;
  }
  interface SessionEvent {
    id: string; type: 'session.cancelled'; mode: Mode; created_at: string;
    session: { id: string; customer_ref: string; order_ref: string | null; location: number };
  }
  interface TestEvent { id: string; type: 'webhook.test'; mode: Mode; created_at: string; challenge: string }

  class ApiError extends Error { code: string; status: number; field: string | null; requestId: string | null; details: Record<string, unknown> }
  class WebhookError extends Error {}
  export { DrWeedy };
}

export = DrWeedy;
