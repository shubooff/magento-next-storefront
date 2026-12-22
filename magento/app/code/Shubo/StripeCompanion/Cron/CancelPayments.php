<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Cron;

use Shubo\StripeCompanion\Model\CancelPayments as Service;

/**
 * Every minute, in a cron group of its own.
 */
class CancelPayments
{
    public function __construct(private readonly Service $service)
    {
    }

    public function execute(): void
    {
        $this->service->run();
    }
}
