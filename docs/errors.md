# Errors

```json
{"error": {"code": "missing_field", "message": "customer_ref is required.", "field": "customer_ref", "request_id": "req_…", "docs_url": "…"}}
```

Read `code` in your program: the messages may change. Tell `request_id` to our support.

PHP: `\DrWeedy\ApiException` with `errorCode()`, `field()`, `requestId()`, `details()`.
Node.js: `DrWeedy.ApiError` with `code`, `field`, `requestId`, `details`.

## The key

#### missing_credentials
The request has no key or signature headers. The SDK sends them by itself.

#### invalid_key
There is no such key. Check that you copied it whole.

#### key_revoked
The key is revoked. Create a new one in Developers.

#### invalid_signature
The secret part of the key is wrong, or the request was changed on its way. `details.signed` is the string we signed
for your request: compare it with the string your code signs. A different body hash at the end means the body sent is
not the body signed (sign the exact bytes you send). Without the SDK, check the
[signature](api.md#requests-without-the-sdk): the path includes the query string and the last slash.

#### timestamp_out_of_range
The clock of your server is off by more than 5 minutes. Turn on time synchronization.

#### api_disabled
API access is off for the key's shop or for your account. Contact Dr. Weedy.

#### live_paused
Live orders of the shop are paused in your account (Developers → the shop → Pause live orders). Show the customer that
ordering is not available for now. Test orders work.

## The request

#### invalid_json
The body is not a JSON object.

#### missing_field
A required field is empty, see `field`.

#### invalid_field
A field has a wrong value, see `field` and the message. A `location` of another shop is refused: `details.location` is
the shop of the key, and each shop has its own keys.

#### state_required
The shop has forms for several states. Pass `state`; `details.states` lists them.

#### form_not_found
The shop has no order form yet. Contact Dr. Weedy.

#### domain_required
The shop has no site yet. Dr. Weedy adds it from the shop's profile: contact us.

#### webhook_required
A live form needs a connected live webhook, or you would not learn about the payment.

#### order_already_paid
The order with this `order_ref` is paid; `details.order_id` is its id. Show the customer its status instead of the form.

#### idempotency_mismatch
This `Idempotency-Key` was used for a different request.

#### request_in_progress
The first request with this `Idempotency-Key` is still running. Repeat a little later; the SDK does.

#### not_found
There is no such address. Addresses end with a slash.

#### method_not_allowed
The address does not take this HTTP method.

#### order_not_found
Your key has no order with this id. A test key does not see live orders, and the other way round.

#### recommendation_not_available
The letter of this order cannot be given yet: wait for `order.recommendation_ready`. Only California orders have it.

#### recommendation_expired
The recommendation of this order has expired and is no longer given.

## The webhook

#### webhook_not_found
No webhook is connected for this mode.

#### webhook_test_failed
Your address did not pass the [test](webhooks.md#the-connection-test) and is not saved. The message says what is wrong,
`details.test.checks` lists every check.

## Our side

#### rate_limited
Too many requests. Wait for the seconds in `Retry-After`.

#### internal_error
Something broke on our side. Repeat later; if it stays, send us the `request_id`.

#### not_configured
The API is switched off on our server. Contact Dr. Weedy.

## Only in the SDK

#### network_error
There was no answer after three attempts.

#### maintenance
Our daily maintenance, about 3 minutes.

#### bad_response
The answer is not from the API: a proxy or a firewall may be in the way.
