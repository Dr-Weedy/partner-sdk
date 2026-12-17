<?php

// The address you connect as the webhook.
require __DIR__ . '/../../php/autoload.php';

$drWeedy = new \DrWeedy\Client(getenv('DR_WEEDY_KEY'));

$drWeedy->handleWebhook(function (array $event) {
    $order = $event['order'];

    // Save $order['status'] for the customer $order['customer_ref'] in your database.
    error_log($event['type'] . ': ' . $order['id'] . ' is ' . $order['status']);
});
