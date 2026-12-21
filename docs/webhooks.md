# Webhooks

We send a `POST` with JSON to the address of the order's shop when something happens to an order. Each shop has its own
address for each mode, signed with the keys of that shop.

```json
{
  "id": "evt_4da46b8fdee3cbf65f320ec7",
  "type": "order.status_changed",
  "mode": "live",
  "created_at": "2026-12-17T18:20:11Z",
  "previous_status": "doctor_review",
  "order": { "id": "ord_…", "status": "approved", "paid": true, "customer_ref": "user-42", "…": "…" }
}
```

`order` is the whole [order](api.md#order). `order.paid`, `order.payment_declined` and `session.cancelled` are sent at once,
before the form closes and sends the customer to your page.

| Event | When |
|---|---|
| `order.created` | The customer has filled in the form |
| `order.paid` | The payment is received |
| `order.status_changed` | Any other change of the status |
| `order.recommendation_ready` | California: the recommendation letter is with the customer and may be downloaded, see [the letter](api.md#recommendation-letter) |
| `order.payment_declined` | The customer left the payment page without paying. The order is kept, `awaiting_payment`: it may still be paid later from our email, then `order.paid` comes |
| `session.cancelled` | The customer stopped on the form: no order is made. Instead of `order` it has `session`: `id`, `customer_ref`, `order_ref`, `location` |
| `webhook.test` | The connection test. The SDK answers it, your function is not called |

## Statuses

| Status | |
|---|---|
| `awaiting_payment` | Created, not paid. The customer may also pay later by a link from our email |
| `paid` | Paid |
| `manager_review` | Our manager checks the application |
| `doctor_review` | The doctor reviews the application |
| `approved` | The doctor approved |
| `denied` | The doctor denied |
| `completed` | The documents are sent to the customer |
| `cancelled` | Cancelled |

An order does not have to go through all of them. We may add statuses: do not fail on one you do not know.

## Rules

- Answer `2xx` within 10 seconds. Do long work later.
- Any other answer, and we repeat after 1 minute, 5 minutes, 30 minutes, 2 hours and 24 hours. After that use
  `getOrder()`. Once your handler is fixed, **Send again** in the journal of your account sends a failed or waiting
  event at once.
- The events of one order come one after another: the next one waits until the previous one is accepted.
- The same event may come twice. Remember `id`, or save the status in a way that a repeat does no harm.
- The address must be `https://`, on the standard port, with a valid certificate. Redirects are not followed.

## The connection test

**Test and save** and **Send a test** in your account, `connectWebhook()` and `testWebhook()` do the same:

1. we send a signed `webhook.test` with a random `challenge`;
2. your address answers `200` with `{"challenge": "<the same value>"}`;
3. we send it again with a wrong signature, and your address must refuse it with a `4xx` code.

The address is saved only when all of this passes. A failed test leaves the previous address working.

## Checking the signature without the SDK

`DrWeedy-Signature: t=1797531269,v1=5257a8…,v1=…`

1. Take `t` and every `v1`. There is one `v1` for each of your working keys, so you can change keys without losing events.
2. Count the hex HMAC-SHA256 of `webhook.{t}.{raw body}` with the secret part of your key.
3. Accept the request if any `v1` is equal to it (compare in constant time) and `t` is at most 5 minutes old.

In a framework use the raw body, not the parsed one: `parseWebhook($rawBody, $signatureHeader)` returns the event or throws.
