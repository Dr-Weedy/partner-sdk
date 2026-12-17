<?php

namespace DrWeedy;

/**
 * The API refused the request. errorCode() is stable, the message is for the developer.
 */
class ApiException extends \RuntimeException
{
    /** @var string */
    private $errorCode;
    /** @var int */
    private $httpStatus;
    /** @var array */
    private $error;

    public function __construct(string $message, string $errorCode, int $httpStatus = 0, array $error = [])
    {
        parent::__construct($message, $httpStatus);
        $this->errorCode = $errorCode;
        $this->httpStatus = $httpStatus;
        $this->error = $error;
    }

    /** @return string e.g. "invalid_field"; "network_error" when there was no answer */
    public function errorCode(): string
    {
        return $this->errorCode;
    }

    public function httpStatus(): int
    {
        return $this->httpStatus;
    }

    /** @return string|null the field of your request the error is about */
    public function field(): ?string
    {
        return $this->error['field'] ?? null;
    }

    /** @return string|null tell it to our support */
    public function requestId(): ?string
    {
        return $this->error['request_id'] ?? null;
    }

    public function details(): array
    {
        return $this->error['details'] ?? [];
    }
}
