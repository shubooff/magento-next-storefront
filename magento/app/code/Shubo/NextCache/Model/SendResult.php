<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model;

final class SendResult
{
    public function __construct(
        /** HTTP status, or 0 when no answer came */
        public readonly int $status,
        public readonly ?string $error = null
    ) {
    }

    public function isSuccess(): bool
    {
        return $this->status >= 200 && $this->status < 300;
    }
}
