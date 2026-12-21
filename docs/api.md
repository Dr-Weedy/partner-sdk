# API reference

Base address: `https://dr-weedy.com/partner/v1/`. Every address ends with a slash. Requests and answers are JSON, dates are UTC,
money is a string with two decimals in US dollars.

| What | PHP | Node.js | Request |
|---|---|---|---|
| Form, ready HTML | `embed($params)` | `embed(params)` | — |
| Form address | `createSession($params)` | `createSession(params)` | `POST sessions/` |
| One order | `getOrder($id)` | `getOrder(id)` | `GET orders/{id}/` |
| Recommendation letter (PDF) | `getRecommendation($id)` | `getRecommendation(id)` | `GET orders/{id}/recommendation/` |
| Orders | `findOrders($filter)` | `findOrders(filter)` | `GET orders/` |
| The shop: states, prices | `locations()` | `locations()` | `GET locations/` |
| Check the key, its shop and sites | `ping()` | `ping()` | `GET ping/` |
| Connect a webhook | `connectWebhook($url)` | `connectWebhook(url)` | `PUT webhook/` |
| Webhook now | `getWebhook()` | `getWebhook()` | `GET webhook/` |
| Test the webhook | `testWebhook()` | `testWebhook()` | `POST webhook/test/` |
| Disconnect it | `disconnectWebhook()` | `disconnectWebhook()` | `DELETE webhook/` |

A key works only with its own shop and mode: it sees the orders of its shop only, and a test key never sees live
orders. `locations()` lists that one shop.

## Form address

| Field | | |
|---|---|---|
| `customer_ref` | required | Your id of the customer, up to 100 characters without spaces |
| `order_ref` | recommended | Your id of the order. While it is not paid, a new address continues the same order |
| `location` | optional | The shop is that of the key. If you pass it, it must be the key's shop |
| `state` | with forms for several states | Two letters: `IL` |
| `success_url` | optional | Your page for the customer after the payment |
| `cancel_url` | optional | Your page after the customer stopped on the form: no order is made |
| `payment_cancel_url` | optional | Your page after the customer left the payment page without paying: the order is kept unpaid |
| `customer` | | `first_name`, `last_name`, `email`, `phone` (US), `date_of_birth` (`YYYY-MM-DD`, 18 or older), `address`, `apt`, `city`, `zip`. What you send is filled in and closed for editing, the customer types the rest. The checks are those of the form: names and the city take letters, digits, spaces and `. ' -`; the zip takes letters, digits, spaces and `-` |

The answer, `session`:

```json
{
  "id": "ses_2091975d415e7eddbbf9",
  "url": "https://dr-weedy.com/...",
  "embed_url": "https://dr-weedy.com/partner/v1/embed.js?v=3f9c1a2b7d4e",
  "expires_at": "2026-12-17T18:30:00Z",
  "mode": "test",
  "location": 54729,
  "state": "IL",
  "price": "60.00",
  "order_id": null
}
```

`id` names the session in the journal of your account: search for it there. `order_id` is set when the address continues
an earlier order.

`embed_url` is the script that shows the form, with its current version in the address. Use it as it is, each time: the API
version you have chosen stays, while our fixes of the script reach your customers at once — a new file gets a new address,
so no browser keeps the old one.

## Order

```json
{
  "id": "ord_b1a6eb53b4444c21448315d8",
  "mode": "live",
  "status": "doctor_review",
  "paid": true,
  "amount": "60.00",
  "currency": "USD",
  "customer_ref": "user-42",
  "order_ref": "cart-1001",
  "location": 54729,
  "created_at": "2026-12-17T18:14:29Z",
  "paid_at": "2026-12-17T18:16:02Z",
  "recommendation_ready_at": null,
  "updated_at": "2026-12-17T18:20:11Z"
}
```

The [statuses](webhooks.md#statuses) are the same as in the webhooks. The doctor's reasons and the medical answers of the
form are never shared.

### Recommendation letter

California orders get a recommendation letter. When the email with it has gone to the customer of a paid order, we send
`order.recommendation_ready` and set `recommendation_ready_at`; from then on `getRecommendation($id)` returns the PDF, so
your customer can download it from your site. Only your shop's own orders made through the API; the letter is not given
after it expires (`recommendation_expired`). A test order of a California form gets a sample PDF once it is paid.

`findOrders` takes `customer_ref`, `order_ref`, `limit` (20 by default, up to 100) and `after`: the id of the last order of the
previous page. It returns `{"orders": [...], "has_more": false}`, newest first.

## The form on the page

`embed()` prints the form and its script. To place it from your own JavaScript, pass `session.url` and `session.embed_url`
to the page:

```html
<div id="card"></div>
<script src="<?= htmlspecialchars($session['embed_url']) ?>"></script>
<script>
  const form = DrWeedy.mount('#card', {
    url: sessionUrl,
    onPaid: (order) => { /* paid, the form is closed */ },
    onExpired: () => { /* get a new address from your server */ }
  });
  // form.close() removes it
</script>
```

| Option | Event on the element, bubbles | When |
|---|---|---|
| `onReady` | `drweedy:ready` | The form or its next page is shown |
| `onStep` | `drweedy:step` | The customer moved to another step |
| `onPaid` | `drweedy:paid` | Paid. The form is already closed, `event.detail` is the order |
| `onFinish` | `drweedy:finish` | Finished, paid or not: also sent when your price is paid by you and not by the customer |
| `onExpired` | `drweedy:expired` | The address is used up or older than 30 minutes |
| `onCancel` | `drweedy:cancel` | The customer pressed Cancel. `stage: 'form'` — no order is made, `session` names it; `stage: 'payment'` — the order is kept unpaid and may be paid later from our email. The form is already closed |
| `onError` | `drweedy:error` | The form has not answered for 20 seconds, `{reason: 'no_answer'}`: the browser or a blocker did not let it in, or your site is not in your list of domains. Show the customer another way to order. We are told about it too |

### Back to your pages

The form has a **Cancel** button by the button of every step, and the payment page a **Don’t pay now** button by the
payment one. With `success_url`, `cancel_url` and `payment_cancel_url` in the session, the script sends the whole page
there by itself; without them, use the events. The addresses must be on the sites of the shop.

Your server learns first: `order.paid`, `session.cancelled` and `order.payment_declined` are sent to your webhook before
the form closes (we wait up to 10 seconds for your answer). When the customer reaches your page, your order already has its
state.

If your page has a fixed header, pass its height as `offsetTop` (a number, or a function that returns it): the form keeps
its floating order card, its windows and its scrolling clear of the header. Without your own script, put it on the element:
`<div data-drweedy-url="..." data-drweedy-offset-top="64"></div>`.

The form takes the width of its container and sets its own height. If your site sends a `Content-Security-Policy`, allow
`https://dr-weedy.com` in `frame-src` and `script-src`.

### Pausing live orders

In your account, Developers → the shop → **Pause live orders** stops live orders at once: a new live session is refused
with `live_paused`, and a customer with a form already open sees a window that ordering is not available, with Cancel
and our support. No order and no payment can be made then; Cancel sends `session.cancelled` or
`order.payment_declined` as usual. Orders already made go on: statuses, webhooks, the recommendation. Test orders are not
touched. The same window shows when the key that made the form is revoked. `ping()` tells `live_paused`.

### Live debugging

In your account, Developers → **Live debugging**, enter the address of your page with a test form and press
**Open and watch**. Your page opens in a new tab, and the account tab shows as it happens what your server sent us and
what we answered, the events of the form on your page, the webhooks with your answers, and what stopped the form: a site
not in your list, your `Content-Security-Policy`, a block page. The script tells only the account tab that opened your
page, so your customers see nothing, and it works only with a test key. A page with `Cross-Origin-Opener-Policy:
same-origin` cuts the link with the tab that opened it: turn that header off while you debug.

## Requests without the SDK

The key has two parts separated by a dot: `key_id.secret`. Send with every request:

| Header | Value |
|---|---|
| `DrWeedy-Key` | `key_id` |
| `DrWeedy-Timestamp` | Unix time in seconds, at most 5 minutes off |
| `DrWeedy-Signature` | hex HMAC-SHA256 with the secret of `request.{timestamp}.{METHOD}.{path}.{sha256 of the body in hex}` |
| `User-Agent` | Any, for example the name of your site: requests without it are blocked |
| `Idempotency-Key` | For `POST`: any unique string. A repeat with the same one gets the first answer for 24 hours |

`path` starts with `/partner/v1/` and includes the query string. The SHA-256 of an empty body is used when there is none.

Limit: 120 requests a minute for a key. The answer `429` has a `Retry-After` header. Every day our service is closed for about 3
minutes and answers `503`. The SDK repeats short failures by itself; after three attempts you get an exception, so show the
customer a "try again later" message.
