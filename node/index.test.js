'use strict';

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const http = require('http');
const DrWeedy = require('./index');

const KEY = 'dw_test_abc.s3cret';
const sign = (body, secret = 's3cret', time = Math.floor(Date.now() / 1000)) => `t=${time},v1=${crypto.createHmac('sha256', secret).update(`webhook.${time}.${body}`).digest('hex')}`;

/** Runs fn with a server that answers with the given function and records the requests. */
async function withServer(answer, fn) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = { method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString() };
    requests.push(request);
    const [status, data, headers = {}] = answer(request, requests.length);
    res.writeHead(status, headers);
    res.end(typeof data === 'string' ? data : JSON.stringify(data));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await fn(new DrWeedy(KEY, { baseUrl: `http://127.0.0.1:${server.address().port}` }), requests);
  } finally {
    server.close();
  }
}

test('a wrong key is refused at once', () => {
  assert.throws(() => new DrWeedy('dw_test_abc'), TypeError);
  assert.throws(() => new DrWeedy(undefined), TypeError);
});

test('requests are signed', async () => {
  await withServer(() => [201, { session: { url: 'https://x/?a=1&b=2' } }], async (client, requests) => {
    const html = await client.embed({ customer_ref: 'ü' });
    const [{ headers, body, method, url }] = requests;
    const hash = crypto.createHash('sha256').update(body).digest('hex');
    const expected = crypto.createHmac('sha256', 's3cret').update(`request.${headers['drweedy-timestamp']}.${method}.${url}.${hash}`).digest('hex');
    assert.strictEqual(headers['drweedy-signature'], expected);
    assert.strictEqual(headers['drweedy-key'], 'dw_test_abc');
    assert.ok(html.includes('data-drweedy-url="https://x/?a=1&amp;b=2"'));
  });
});

test('a temporary failure is repeated with the same Idempotency-Key', async () => {
  await withServer((request, n) => (n < 3 ? [503, '<html>'] : [201, { session: { url: 'u' } }]), async (client, requests) => {
    await client.createSession({ customer_ref: 'a' });
    assert.strictEqual(requests.length, 3);
    assert.strictEqual(new Set(requests.map((r) => r.headers['idempotency-key'])).size, 1);
  });
});

test('an error of the request is not repeated and tells the code', async () => {
  await withServer(() => [422, { error: { code: 'missing_field', message: 'm', field: 'customer_ref', request_id: 'req_1' } }], async (client, requests) => {
    await assert.rejects(client.createSession({}), (error) => error instanceof DrWeedy.ApiError && error.code === 'missing_field'
      && error.field === 'customer_ref' && error.requestId === 'req_1' && error.status === 422);
    assert.strictEqual(requests.length, 1);
  });
});

test('webhooks: only a fresh request with our signature passes', () => {
  const client = new DrWeedy(KEY);
  const body = '{"type":"order.paid"}';
  assert.strictEqual(client.parseWebhook(body, sign(body)).type, 'order.paid');
  assert.strictEqual(client.parseWebhook(Buffer.from(body), `${sign(body, 'other')},${sign(body).split(',')[1]}`).type, 'order.paid');
  assert.throws(() => client.parseWebhook(body, sign(body, 'other')), DrWeedy.WebhookError);
  assert.throws(() => client.parseWebhook(body + ' ', sign(body)), DrWeedy.WebhookError);
  assert.throws(() => client.parseWebhook(body, sign(body, 's3cret', 1000)), DrWeedy.WebhookError);
  assert.throws(() => client.parseWebhook(body, ''), DrWeedy.WebhookError);
});

test('webhookHandler answers the connection test, events and forgeries', async () => {
  const client = new DrWeedy(KEY);
  const events = [];
  const server = http.createServer(client.webhookHandler((event) => {
    if (event.type === 'order.failing') throw new Error('expected by the test');
    events.push(event.type);
  }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const post = (body, signature) => new Promise((resolve, reject) => {
    const req = http.request({ port: server.address().port, host: '127.0.0.1', method: 'POST', headers: { 'DrWeedy-Signature': signature } }, async (res) => {
      let text = '';
      for await (const chunk of res) text += chunk;
      resolve([res.statusCode, JSON.parse(text)]);
    });
    req.on('error', reject);
    req.end(body);
  });
  try {
    const ping = '{"type":"webhook.test","challenge":"c1"}';
    assert.deepStrictEqual(await post(ping, sign(ping)), [200, { challenge: 'c1' }]);
    assert.strictEqual((await post(ping, sign(ping, 'other')))[0], 400);
    const paid = '{"type":"order.paid"}';
    assert.deepStrictEqual(await post(paid, sign(paid)), [200, { received: true }]);
    const failing = '{"type":"order.failing"}';
    assert.strictEqual((await post(failing, sign(failing)))[0], 500);
    assert.deepStrictEqual(events, ['order.paid']);
  } finally {
    server.close();
  }
});
