<?php

namespace DrWeedy;

/**
 * Dr. Weedy Partner API: the order form on your site, orders and webhooks.
 *
 *     $drWeedy = new \DrWeedy\Client(getenv('DR_WEEDY_KEY'));
 *     echo $drWeedy->embed(['customer_ref' => 'user-42']);
 */
class Client
{
    public const VERSION = '1.0.0';

    private const WEBHOOK_TOLERANCE = 300;
    private const ATTEMPTS = 3;

    /** @var string */
    private $keyId;
    /** @var string */
    private $secret;
    /** @var string */
    private $baseUrl;
    /** @var int */
    private $timeout;
    /** @var bool */
    private $verifyTls;

    /**
     * @param string $key the whole key from your Dr. Weedy account: dw_test_... or dw_live_...
     * @param array $options base_url; timeout, seconds; verify_tls, false only for a local copy with its own certificate
     */
    public function __construct(string $key, array $options = [])
    {
        $parts = explode('.', trim($key));
        if (count($parts) !== 2 || !preg_match('/^dw_(test|live)_/', $parts[0]) || $parts[1] === '')
        {
            throw new \InvalidArgumentException('The Dr. Weedy key must look like dw_test_xxxx.yyyy: copy it whole.');
        }
        $this->keyId = $parts[0];
        $this->secret = $parts[1];
        $this->baseUrl = rtrim($options['base_url'] ?? 'https://dr-weedy.com', '/');
        $this->timeout = (int) ($options['timeout'] ?? 15);
        $this->verifyTls = (bool) ($options['verify_tls'] ?? true);
    }

    /**
     * HTML of the order form, ready to print in your page. The page gets the events drweedy:paid and drweedy:finish.
     *
     * @param array $params the same as createSession()
     * @return string
     */
    public function embed(array $params): string
    {
        $session = $this->createSession($params);
        return '<div data-drweedy-url="' . htmlspecialchars($session['url'], ENT_QUOTES) . '"></div>'
            . '<script src="' . htmlspecialchars($session['embed_url'] ?? $this->baseUrl . '/partner/v1/embed.js', ENT_QUOTES) . '" async></script>';
    }

    /**
     * One-time address of the form. It opens once, within 30 minutes: create it when the page is shown, do not store it.
     *
     * @param array $params customer_ref (required), order_ref, location, state, customer: [first_name, last_name, email,
     *                      phone, date_of_birth, address, apt, city, zip]
     * @return array id, url, embed_url, expires_at, mode, location, state, price, order_id
     */
    public function createSession(array $params): array
    {
        return $this->request('POST', 'sessions/', $params)['session'];
    }

    /**
     * @param string $id ord_...
     * @return array
     */
    public function getOrder(string $id): array
    {
        return $this->request('GET', 'orders/' . rawurlencode($id) . '/')['order'];
    }

    /**
     * @param array $filter customer_ref, order_ref, limit (up to 100), after (id of the last order of the previous page)
     * @return array orders, has_more
     */
    public function findOrders(array $filter = []): array
    {
        return $this->request('GET', 'orders/' . ($filter ? '?' . http_build_query($filter) : ''));
    }

    /**
     * @return array your locations with their states and prices
     */
    public function locations(): array
    {
        return $this->request('GET', 'locations/')['locations'];
    }

    /**
     * Checks the key and the settings of the account.
     *
     * @return array ok, mode, partner, shop (id, name), live_paused, domains, webhook
     */
    public function ping(): array
    {
        return $this->request('GET', 'ping/');
    }

    /**
     * Tests the address and saves it when the test passes.
     *
     * @param string $url
     * @return array url, verified_at, last_error
     */
    public function connectWebhook(string $url): array
    {
        return $this->request('PUT', 'webhook/', ['url' => $url])['webhook'];
    }

    /**
     * @return array|null null when no webhook is connected
     */
    public function getWebhook(): ?array
    {
        return $this->request('GET', 'webhook/')['webhook'];
    }

    /**
     * Repeats the test of the connected webhook.
     *
     * @return array ok, checks
     */
    public function testWebhook(): array
    {
        return $this->request('POST', 'webhook/test/')['test'];
    }

    public function disconnectWebhook(): void
    {
        $this->request('DELETE', 'webhook/');
    }

    /**
     * The recommendation letter (PDF) of a California order of yours, once order.recommendation_ready has come and until
     * it expires. A test order gives a sample.
     *
     * @param string $id ord_...
     * @return string the bytes of the PDF
     */
    public function getRecommendation(string $id): string
    {
        return $this->request('GET', 'orders/' . rawurlencode($id) . '/recommendation/', null, true)['content'];
    }

    /**
     * The whole webhook script: checks the signature, answers the connection test, passes the event to your function.
     * An exception in the function answers 500, and the event comes again later.
     *
     * @param callable $handler function (array $event): void
     * @return void
     */
    public function handleWebhook(callable $handler): void
    {
        header('Content-Type: application/json');
        try
        {
            $event = $this->parseWebhook((string) file_get_contents('php://input'), (string) ($_SERVER['HTTP_DRWEEDY_SIGNATURE'] ?? ''));
        }
        catch (WebhookException $e)
        {
            http_response_code(400);
            echo json_encode(['error' => $e->getMessage()]);
            return;
        }

        if ($event['type'] === 'webhook.test')
        {
            echo json_encode(['challenge' => $event['challenge']]);
            return;
        }
        try
        {
            $handler($event);
        }
        catch (\Throwable $e)
        {
            http_response_code(500);
            echo json_encode(['error' => 'The handler failed']);
            error_log('Dr. Weedy webhook ' . $event['id'] . ': ' . $e->getMessage());
            return;
        }
        echo json_encode(['received' => true]);
    }

    /**
     * For a framework: checks the signature and returns the event. Answer webhook.test with {"challenge": $event['challenge']}.
     *
     * @param string $body the raw body, not the parsed one
     * @param string $signature the DrWeedy-Signature header
     * @return array
     */
    public function parseWebhook(string $body, string $signature): array
    {
        $time = null;
        $signatures = [];
        foreach (explode(',', $signature) as $part)
        {
            $pair = explode('=', trim($part), 2);
            if ($pair[0] === 't' && isset($pair[1]) && ctype_digit($pair[1]))
            {
                $time = (int) $pair[1];
            }
            elseif ($pair[0] === 'v1' && isset($pair[1]))
            {
                $signatures[] = $pair[1];
            }
        }

        $expected = hash_hmac('sha256', 'webhook.' . $time . '.' . $body, $this->secret);
        $valid = false;
        foreach ($signatures as $candidate)
        {
            $valid = hash_equals($expected, $candidate) || $valid;
        }
        if ($time === null || !$valid)
        {
            throw new WebhookException('The signature does not match');
        }
        if (abs(time() - $time) > self::WEBHOOK_TOLERANCE)
        {
            throw new WebhookException('The request is too old');
        }

        $event = json_decode($body, true);
        if (!is_array($event) || empty($event['type']))
        {
            throw new WebhookException('The body is not an event');
        }
        return $event;
    }

    /**
     * Signs and sends a request; repeats it when the network or the server fails for a moment. A repeated POST carries
     * the same Idempotency-Key, so nothing is created twice.
     *
     * @param string $method
     * @param string $path address after /partner/v1/, with the slash at the end
     * @param array|null $data
     * @return array
     */
    private function request(string $method, string $path, ?array $data = null, bool $file = false): array
    {
        $uri = '/partner/v1/' . $path;
        $body = $data === null ? '' : json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if ($body === false)
        {
            throw new \InvalidArgumentException('The data cannot be sent as JSON: ' . json_last_error_msg());
        }
        $idempotencyKey = bin2hex(random_bytes(16));

        for ($attempt = 1; ; $attempt++)
        {
            $time = time();
            $headers = [
                $file ? 'Accept: application/pdf, application/json' : 'Accept: application/json',
                'Content-Type: application/json',
                'DrWeedy-Key: ' . $this->keyId,
                'DrWeedy-Timestamp: ' . $time,
                'DrWeedy-Signature: ' . hash_hmac('sha256', 'request.' . $time . '.' . $method . '.' . $uri . '.' . hash('sha256', $body), $this->secret),
                'User-Agent: DrWeedy-PHP/' . self::VERSION,
            ];
            if ($method === 'POST')
            {
                $headers[] = 'Idempotency-Key: ' . $idempotencyKey;
            }

            $retryAfter = 0;
            $ch = curl_init($this->baseUrl . $uri);
            curl_setopt_array($ch, [
                CURLOPT_CUSTOMREQUEST  => $method,
                CURLOPT_HTTPHEADER     => $headers,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_CONNECTTIMEOUT => 5,
                // Connecting a webhook waits for our two calls to your server.
                CURLOPT_TIMEOUT        => strpos($path, 'webhook') === 0 ? max($this->timeout, 30) : $this->timeout,
                CURLOPT_SSL_VERIFYPEER => $this->verifyTls,
                CURLOPT_SSL_VERIFYHOST => $this->verifyTls ? 2 : 0,
                CURLOPT_HEADERFUNCTION => function ($ch, $line) use (&$retryAfter)
                {
                    if (stripos($line, 'Retry-After:') === 0)
                    {
                        $retryAfter = (int) trim(substr($line, 12));
                    }
                    return strlen($line);
                },
            ]);
            if ($body !== '')
            {
                curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
            }
            $answer = curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            $networkError = $answer === false ? curl_error($ch) : '';

            if ($file && $status >= 200 && $status < 300 && is_string($answer))
            {
                return ['content' => $answer];
            }
            $result = is_string($answer) ? json_decode($answer, true) : null;
            if ($status >= 200 && $status < 300 && is_array($result))
            {
                return $result;
            }

            $error = is_array($result) && isset($result['error']) && is_array($result['error']) ? $result['error'] : [];
            $code = $error['code'] ?? ($status === 0 ? 'network_error' : ($status === 503 ? 'maintenance' : 'bad_response'));
            $canRepeat = $status === 0 || in_array($status, [429, 502, 503, 504], true) || $code === 'request_in_progress';
            // A long wait is for your code to decide: a page must not hang for half a minute.
            if (!$canRepeat || $attempt >= self::ATTEMPTS || $retryAfter > 5)
            {
                throw new ApiException($error['message'] ?? ($networkError !== '' ? $networkError : 'Unexpected answer: HTTP ' . $status), $code, $status, $error);
            }
            usleep(max($retryAfter * 1000000, 400000 * $attempt));
        }
    }
}
