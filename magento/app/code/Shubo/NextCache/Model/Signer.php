<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model;

/**
 * X-Shubo-Signature (spec 01, section 5): v1=<hex HMAC-SHA256(secret, timestamp + "." + raw body)>.
 */
final class Signer
{
    public static function sign(string $secret, int $timestamp, string $body): string
    {
        return 'v1=' . hash_hmac('sha256', $timestamp . '.' . $body, $secret);
    }
}
