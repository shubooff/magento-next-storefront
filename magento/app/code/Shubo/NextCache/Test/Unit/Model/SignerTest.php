<?php
declare(strict_types=1);

namespace Shubo\NextCache\Test\Unit\Model;

use PHPUnit\Framework\TestCase;
use Shubo\NextCache\Model\Signer;

class SignerTest extends TestCase
{
    public function testSignsTimestampDotBody(): void
    {
        $secret = str_repeat('c', 64);
        $body = '{"version":1}';
        self::assertSame(
            'v1=' . hash_hmac('sha256', '1795083302.' . $body, $secret),
            Signer::sign($secret, 1_795_083_302, $body)
        );
        self::assertMatchesRegularExpression('/^v1=[0-9a-f]{64}$/', Signer::sign($secret, 1, ''));
    }
}
