<?php

// The order form on your page. Run: DR_WEEDY_KEY=dw_test_... php -S localhost:8000 -t examples/php
require __DIR__ . '/../../php/autoload.php';

$drWeedy = new \DrWeedy\Client(getenv('DR_WEEDY_KEY'));
?>
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Medical card</title></head>
<body>
<h1>Get your medical card</h1>

<?= $drWeedy->embed([
    'customer_ref' => 'user-42',
    'customer'     => ['first_name' => 'Emily', 'last_name' => 'Carter', 'email' => 'emily@example.com'],
]) ?>

<script>
    document.addEventListener('drweedy:paid', function (event) {
        alert('Thank you! Order ' + event.detail.id + ' is paid.');
    });
</script>
</body>
</html>
