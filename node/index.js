'use strict';

const crypto = require('crypto');
const http = require('http');
const https = require('https');

const VERSION = '1.0.1';
const WEBHOOK_TOLERANCE = 300;
const ATTEMPTS = 3;

/** The API refused the request. `code` is stable, the message is for the developer. */
class ApiError extends Error {
  constructor(message, code, status = 0, error = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.field = error.field || null;
    this.requestId = error.request_id || null;
    this.details = error.details || {};
  }
}

/** The webhook request is not from Dr. Weedy, or it is too old. */
class WebhookError extends Error {
  constructor(message) {
    super(message);
    this.name = 'WebhookError';
  }
}

const hmac = (secret, text) => crypto.createHmac('sha256', secret).update(text).digest('hex');
const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/**
 * Dr. Weedy Partner API: the order form on your site, orders and webhooks.
 *
 *     const drWeedy = new DrWeedy(process.env.DR_WEEDY_KEY);
 *     const html = await drWeedy.embed({customer_ref: 'user-42'});
 */
class DrWeedy {
  /** @type {string} */ #secret;

  /**
   * @param {string} key the whole key from your Dr. Weedy account: dw_test_... or dw_live_...
   * @param {{baseUrl?: string, timeout?: number, verifyTls?: boolean}} [options] timeout in ms; verifyTls: false only for
   *   a local copy with its own certificate
   */
  constructor(key, options = {}) {
    const parts = String(key || '').trim().split('.');
    if (parts.length !== 2 || !/^dw_(test|live)_/.test(parts[0]) || !parts[1]) {
      throw new TypeError('The Dr. Weedy key must look like dw_test_xxxx.yyyy: copy it whole.');
    }
    this.keyId = parts[0];
    this.#secret = parts[1];
    this.baseUrl = (options.baseUrl || 'https://dr-weedy.com').replace(/\/+$/, '');
    this.timeout = options.timeout || 15000;
    this.verifyTls = options.verifyTls !== false;
  }

  /** HTML of the order form, ready to print in your page. The page gets the events drweedy:paid and drweedy:finish. */
  async embed(params) {
    const session = await this.createSession(params);
    return `<div data-drweedy-url="${escapeHtml(session.url)}"></div>`
      + `<script src="${escapeHtml(session.embed_url || `${this.baseUrl}/partner/v1/embed.js`)}" async></script>`;
  }

  /** One-time address of the form. It opens once, within 30 minutes: create it when the page is shown, do not store it. */
  async createSession(params) {
    return (await this.#request('POST', 'sessions/', params)).session;
  }

  async getOrder(id) {
    return (await this.#request('GET', `orders/${encodeURIComponent(id)}/`)).order;
  }

  /** @param {object} [filter] customer_ref, order_ref, limit (up to 100), after (id of the last order of the previous page) */
  async findOrders(filter = {}) {
    const query = new URLSearchParams(filter).toString();
    return this.#request('GET', 'orders/' + (query ? `?${query}` : ''));
  }

  /** Your locations with their states and prices. */
  async locations() {
    return (await this.#request('GET', 'locations/')).locations;
  }

  /** Checks the key and the settings of the account. */
  async ping() {
    return this.#request('GET', 'ping/');
  }

  /** Tests the address and saves it when the test passes. */
  async connectWebhook(url) {
    return (await this.#request('PUT', 'webhook/', { url })).webhook;
  }

  async getWebhook() {
    return (await this.#request('GET', 'webhook/')).webhook;
  }

  /** Repeats the test of the connected webhook. */
  async testWebhook() {
    return (await this.#request('POST', 'webhook/test/')).test;
  }

  async disconnectWebhook() {
    await this.#request('DELETE', 'webhook/');
  }

  /**
   * The whole webhook route, for http.createServer and Express: checks the signature, answers the connection test,
   * passes the event to your function. An exception in the function answers 500, and the event comes again later.
   *
   * In Express add the route before express.json(), or give it express.raw({type: '*\/*'}): the signature is made for the raw body.
   *
   * @param {(event: object) => (void|Promise<void>)} handler
   */
  webhookHandler(handler) {
    return async (req, res) => {
      const answer = (status, data) => {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(data));
      };

      let event;
      try {
        event = this.parseWebhook(await readBody(req), req.headers['drweedy-signature'] || '');
      } catch (error) {
        answer(error instanceof WebhookError ? 400 : 500, { error: error.message });
        return;
      }
      if (event.type === 'webhook.test') {
        answer(200, { challenge: event.challenge });
        return;
      }
      try {
        await handler(event);
      } catch (error) {
        console.error(`Dr. Weedy webhook ${event.id}:`, error);
        answer(500, { error: 'The handler failed' });
        return;
      }
      answer(200, { received: true });
    };
  }

  /**
   * Checks the signature and returns the event. Answer webhook.test with {challenge: event.challenge}.
   *
   * @param {string|Buffer} body the raw body, not the parsed one
   * @param {string} signature the DrWeedy-Signature header
   */
  parseWebhook(body, signature) {
    const text = Buffer.isBuffer(body) ? body.toString('utf8') : String(body);
    let time = null;
    const signatures = [];
    for (const part of String(signature).split(',')) {
      const [name, value] = part.trim().split('=');
      if (name === 't' && /^\d+$/.test(value || '')) {
        time = Number(value);
      } else if (name === 'v1' && value) {
        signatures.push(value);
      }
    }

    const expected = hmac(this.#secret, `webhook.${time}.${text}`);
    if (time === null || !signatures.some((candidate) => safeEqual(expected, candidate))) {
      throw new WebhookError('The signature does not match');
    }
    if (Math.abs(Date.now() / 1000 - time) > WEBHOOK_TOLERANCE) {
      throw new WebhookError('The request is too old');
    }

    let event = null;
    try {
      event = JSON.parse(text);
    } catch (error) { /* reported below */ }
    if (!event || !event.type) {
      throw new WebhookError('The body is not an event');
    }
    return event;
  }

  /**
   * Signs and sends a request; repeats it when the network or the server fails for a moment. A repeated POST carries the
   * same Idempotency-Key, so nothing is created twice.
   */
  /**
   * The recommendation letter (PDF) of a California order of yours, once order.recommendation_ready has come and until
   * it expires. A test order gives a sample.
   * @param {string} id ord_...
   * @returns {Promise<Buffer>}
   */
  async getRecommendation(id) {
    return this.#request('GET', `orders/${encodeURIComponent(id)}/recommendation/`, undefined, true);
  }

  async #request(method, path, data, file = false) {
    const uri = `/partner/v1/${path}`;
    const body = data === undefined ? '' : JSON.stringify(data);
    const idempotencyKey = crypto.randomBytes(16).toString('hex');

    for (let attempt = 1; ; attempt++) {
      const time = Math.floor(Date.now() / 1000);
      const bodyHash = crypto.createHash('sha256').update(body).digest('hex');
      const headers = {
        Accept: file ? 'application/pdf, application/json' : 'application/json',
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'DrWeedy-Key': this.keyId,
        'DrWeedy-Timestamp': String(time),
        'DrWeedy-Signature': hmac(this.#secret, `request.${time}.${method}.${uri}.${bodyHash}`),
        'User-Agent': `DrWeedy-Node/${VERSION}`,
      };
      if (method === 'POST') {
        headers['Idempotency-Key'] = idempotencyKey;
      }

      // Connecting a webhook waits for our two calls to your server.
      const timeout = path.startsWith('webhook') ? Math.max(this.timeout, 30000) : this.timeout;
      const answer = await send(this.baseUrl + uri, { method, headers, timeout, rejectUnauthorized: this.verifyTls }, body);
      if (file && answer.status >= 200 && answer.status < 300) {
        return answer.raw;
      }
      let result = null;
      try {
        result = JSON.parse(answer.body);
      } catch (error) { /* handled below */ }
      if (answer.status >= 200 && answer.status < 300 && result) {
        return result;
      }

      const error = (result && result.error) || {};
      const code = error.code || (answer.status === 0 ? 'network_error' : answer.status === 503 ? 'maintenance' : 'bad_response');
      const canRepeat = answer.status === 0 || [429, 502, 503, 504].includes(answer.status) || code === 'request_in_progress';
      // A long wait is for your code to decide: a page must not hang for half a minute.
      if (!canRepeat || attempt >= ATTEMPTS || answer.retryAfter > 5) {
        throw new ApiError(error.message || answer.error || `Unexpected answer: HTTP ${answer.status}`, code, answer.status, error);
      }
      await sleep(Math.max(answer.retryAfter * 1000, 400 * attempt));
    }
  }
}

function send(url, options, body) {
  return new Promise((resolve) => {
    const failed = (error) => resolve({ status: 0, body: '', retryAfter: 0, error: error.message });
    const request = (url.startsWith('https:') ? https : http).request(url, options, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('error', failed);
      response.on('end', () => resolve({
        status: response.statusCode,
        raw: Buffer.concat(chunks),
        body: Buffer.concat(chunks).toString('utf8'),
        retryAfter: Number(response.headers['retry-after']) || 0,
      }));
    });
    request.on('timeout', () => request.destroy(new Error('The request timed out')));
    request.on('error', failed);
    request.end(body);
  });
}

async function readBody(req) {
  if (Buffer.isBuffer(req.body) || typeof req.body === 'string') {
    return req.body;
  }
  if (req.readableEnded) {
    throw new Error('The raw body is already read: add this route before express.json()');
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

module.exports = DrWeedy;
module.exports.DrWeedy = DrWeedy;
module.exports.ApiError = ApiError;
module.exports.WebhookError = WebhookError;
