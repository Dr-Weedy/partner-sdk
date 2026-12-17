'use strict';

// The order form and the webhook. Run: DR_WEEDY_KEY=dw_test_... node examples/node/server.js
const http = require('http');
const DrWeedy = require('../../node');

// DR_WEEDY_URL is only for our own developers.
const local = process.env.DR_WEEDY_URL ? { baseUrl: process.env.DR_WEEDY_URL, verifyTls: false } : {};
const drWeedy = new DrWeedy(process.env.DR_WEEDY_KEY, local);

const webhook = drWeedy.webhookHandler(async (event) => {
  // Save event.order.status for the customer event.order.customer_ref in your database.
  console.log(`${event.type}: ${event.order.id} is ${event.order.status}`);
});

http.createServer(async (req, res) => {
  if (req.url === '/webhook' && req.method === 'POST') {
    await webhook(req, res);
    return;
  }
  if (req.url !== '/') {
    res.statusCode = 404;
    res.end();
    return;
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  try {
    const form = await drWeedy.embed({
      customer_ref: 'user-42',
      location: process.env.DR_WEEDY_LOCATION,
      customer: { first_name: 'Emily', last_name: 'Carter', email: 'emily@example.com' },
    });
    res.end(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Medical card</title></head><body>
<h1>Get your medical card</h1>
${form}
<script>document.addEventListener('drweedy:paid', (event) => alert('Thank you! Order ' + event.detail.id + ' is paid.'));</script>
</body></html>`);
  } catch (error) {
    console.error(error.code, error.message);
    res.statusCode = 502;
    res.end('The form is not available right now, please try again later.');
  }
}).listen(process.env.PORT || 8000, () => console.log(`http://localhost:${process.env.PORT || 8000}`));
