<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model;

interface SenderInterface
{
    /** @param array<string, string> $headers */
    public function post(string $url, string $body, array $headers, int $timeoutSeconds): SendResult;
}
