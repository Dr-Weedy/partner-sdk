# Changelog

## 1.0.1

No change in the libraries.

- README: the webhook handler returns early for `session.cancelled`, which has no `order`; the form can be made in the design of your site.
- Examples: the webhook handlers handle `session.cancelled`; the Node example keeps the TLS check on.
- Releases are published to npm from GitHub Actions with a provenance statement.

## 1.0.0

First release: the order form, orders and webhooks for PHP and Node.js.
