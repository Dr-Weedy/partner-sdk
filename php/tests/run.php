<?php

// No dependencies: php php/tests/run.php
require __DIR__ . '/../autoload.php';

use DrWeedy\Client;
use DrWeedy\WebhookException;

$failed = 0;
$check = function (string $name, bool $ok) use (&$failed) {
    echo ($ok ? 'ok   ' : 'FAIL ') . $name . "\n";
    $failed += $ok ? 0 : 1;
};
$throws = function (string $class, callable $run): bool {
    try {
        $run();
    } catch (\Throwable $e) {
        return $e instanceof $class;
    }
    return false;
};
$sign = function (string $body, string $secret = 's3cret', ?int $time = null): string {
    $time = $time ?? time();
    return 't=' . $time . ',v1=' . hash_hmac('sha256', 'webhook.' . $time . '.' . $body, $secret);
};

$client = new Client('dw_test_abc.s3cret', ['base_url' => 'http://127.0.0.1:1', 'timeout' => 1]);
$body = '{"type":"order.paid"}';

$check('a wrong key is refused at once', $throws(\InvalidArgumentException::class, function () {
    new Client('dw_test_abc');
}));
$check('our webhook passes', $client->parseWebhook($body, $sign($body))['type'] === 'order.paid');
$check('one of two signatures is enough', $client->parseWebhook($body, $sign($body, 'other') . ',' . explode(',', $sign($body))[1])['type'] === 'order.paid');
$check('another secret is refused', $throws(WebhookException::class, function () use ($client, $body, $sign) {
    $client->parseWebhook($body, $sign($body, 'other'));
}));
$check('a changed body is refused', $throws(WebhookException::class, function () use ($client, $body, $sign) {
    $client->parseWebhook($body . ' ', $sign($body));
}));
$check('an old request is refused', $throws(WebhookException::class, function () use ($client, $body, $sign) {
    $client->parseWebhook($body, $sign($body, 's3cret', 1000));
}));
$check('no signature is refused', $throws(WebhookException::class, function () use ($client, $body) {
    $client->parseWebhook($body, '');
}));

try {
    $client->ping();
    $check('no network is an ApiException', false);
} catch (\DrWeedy\ApiException $e) {
    $check('no network is an ApiException', $e->errorCode() === 'network_error');
}

exit($failed ? 1 : 0);
