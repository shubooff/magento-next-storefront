<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Auth;

use Magento\Framework\Webapi\Rest\Request;

/**
 * What the signature and the session are checked against (spec 04, section 5, "Wire contract").
 */
final class SignedRequest
{
    public const HEADER_TIMESTAMP = 'X-Shubo-Timestamp';
    public const HEADER_SIGNATURE = 'X-Shubo-Signature';
    public const HEADER_SESSION = 'X-Shubo-Editor-Session';

    public function __construct(
        public readonly string $method,
        public readonly string $pathWithQuery,
        public readonly string $body,
        public readonly string $timestamp,
        public readonly string $signature,
        public readonly string $sessionToken
    ) {
    }

    public static function fromRequest(Request $request): self
    {
        return new self(
            strtoupper((string) $request->getMethod()),
            (string) $request->getRequestUri(),
            (string) $request->getContent(),
            (string) $request->getHeader(self::HEADER_TIMESTAMP),
            (string) $request->getHeader(self::HEADER_SIGNATURE),
            (string) $request->getHeader(self::HEADER_SESSION)
        );
    }
}
