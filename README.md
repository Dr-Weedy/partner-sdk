# Dr. Weedy Partner SDK

Put the Dr. Weedy medical card application on your own site. The customer fills in the form and pays without leaving your
page; you get the order status by webhook.

PHP 7.4+ and Node.js 16.17+, no dependencies.

## How it works

1. Your server asks for a form address and prints the form in your page: one call, `embed()`.
2. The customer fills in the form and pays Dr. Weedy inside it.
3. The form closes itself. Your page gets the `drweedy:paid` event, your server gets the `order.paid` webhook.
4. A doctor reviews the application. Every new status comes to the webhook.

The form comes in the Dr. Weedy design. We can also make it in the design of your site: write to our support.

## Quick start

### 1. Get a key

In your Dr. Weedy master account open **Developers**, choose the shop and create a **test key**. Each shop has its own
keys, sites and webhook: a shop's key makes orders of that shop only, and they are reported to its webhook. The sites
where the form opens come from the shop's profile at Dr. Weedy; ask us to add another domain, such as a staging one.
Keep the key on the server, for example in the `DR_WEEDY_KEY` environment variable. A test key makes no real orders and
charges no cards.

### 2. Install

| PHP | Node.js |
|---|---|
| `composer require dr-weedy/partner-sdk` | `npm install @dr-weedy/partner-sdk` |

PHP without Composer: copy this repository and `require 'partner-sdk/php/autoload.php';`

### 3. Show the form

PHP:

```php
$drWeedy = new \DrWeedy\Client(getenv('DR_WEEDY_KEY'));

echo $drWeedy->embed([
    'customer_ref' => 'user-42',
]);
```

Node.js:

```js
const DrWeedy = require('@dr-weedy/partner-sdk');
const drWeedy = new DrWeedy(process.env.DR_WEEDY_KEY);

const html = await drWeedy.embed({ customer_ref: 'user-42' });
```

`customer_ref` is your own id of the customer. Do not put an email or a name there.

Call `embed()` every time the page is shown: the form address opens once and lives for 30 minutes.

### 4. Connect the webhook

PHP, `webhook.php`:

```php
$drWeedy->handleWebhook(function (array $event) {
    if ($event['type'] === 'session.cancelled') {
        return; // the customer stopped on the form: $event['session'], no order
    }
    // save $event['order']['status'] for $event['order']['customer_ref']
});
```

Node.js (in Express, add the route before `express.json()`):

```js
app.post('/dr-weedy-webhook', drWeedy.webhookHandler(async (event) => {
  if (event.type === 'session.cancelled') {
    return; // the customer stopped on the form: event.session, no order
  }
  // save event.order.status for event.order.customer_ref
}));
```

Then enter the address in **Developers → Webhook** and press **Test and save**, or call
`$drWeedy->connectWebhook('https://your-site.com/webhook.php')`. We call your address, check the answer, and save it only if
everything works.

### 5. Try it and go live

Open your page and fill in the form. In the test mode the payment page looks like the live one, but the card goes nowhere:
pay with **4111 1111 1111 1111** for a successful payment or **4000 0000 0000 0002** for a declined one, any future date and
any CVV. Check that the order is in your database. The statuses that follow the payment (the manager's and the doctor's
work) are given to a paid test order in your account, Developers → **Test orders**: your webhook gets them as for a real
order. Your server only receives statuses, it never sends them. Then create a
live key, put it in place of the test one and connect the webhook for the live mode: the two modes have separate webhooks.

## Useful options

```php
$drWeedy->embed([
    'customer_ref' => 'user-42',
    'order_ref'    => 'cart-1001',   // your order id: reopening the page continues the same order
    'state'        => 'IL',          // needed when the shop has forms for several states
    'success_url'  => 'https://shop.example.com/order/done',      // your pages the customer comes back to
    'cancel_url'   => 'https://shop.example.com/order/cancelled',
    'payment_cancel_url' => 'https://shop.example.com/order/unpaid',
    'customer'     => [              // filled in and closed for editing; send what you have
        'first_name'    => 'Emily',
        'last_name'     => 'Carter',
        'email'         => 'emily@example.com',
        'phone'         => '+1 312 555 0101',
        'date_of_birth' => '1990-04-12',
        'address'       => '1308 W North Ave',
        'city'          => 'Chicago',
        'zip'           => '60642',
    ],
]);
```

Send `order_ref` whenever you can. Without it, a customer who reloads the page before paying starts a new order.

React to the payment on your page:

```js
document.addEventListener('drweedy:paid', (event) => {
  // event.detail is the order: id, amount, customer_ref, order_ref…
  location.href = '/thank-you';
});
```

This event is for the customer's eyes only. Mark the order as paid from the webhook: a browser can be tampered with.

Check the statuses at any time:

```php
$orders = $drWeedy->findOrders(['customer_ref' => 'user-42'])['orders'];
```

## More

- [API reference](docs/api.md): all methods, the page events, requests without the SDK
- [Webhooks](docs/webhooks.md): events, statuses, retries, checking the signature yourself
- [Errors](docs/errors.md): what each code means and what to do
- Working examples: [PHP](examples/php), [Node.js](examples/node)
