<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model;

/**
 * One storefront the bridge delivers to (spec 08, section 4.3).
 */
final class Target
{
    public function __construct(
        public readonly string $code,
        public readonly string $url,
        public readonly string $secret,
        /** "Name: value", or null */
        public readonly ?string $header = null
    ) {
    }
}
