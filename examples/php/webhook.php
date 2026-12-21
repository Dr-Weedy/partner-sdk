<?php

// The address you connect as the webhook.
require __DIR__ . '/../../php/autoload.php';

$drWeedy = new \DrWeedy\Client(getenv('DR_WEEDY_KEY'));

$drWeedy->handleWebhook(function (array $event) {
    if ($event['type'] === 'session.cancelled') {
        // The customer stopped on the form, no order was made.
        error_log($event['type'] . ': ' . $event['session']['customer_ref'] . ' left the form');
        return;
    }
    $order = $event['order'];

    // Save $order['status'] for the customer $order['customer_ref'] in your database.
    error_log($event['type'] . ': ' . $order['id'] . ' is ' . $order['status']);
});
