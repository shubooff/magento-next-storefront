<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Cron;

use Shubo\StripeCompanion\Model\TellLostPayments as Service;

/**
 * Every minute, in the module's own cron group.
 */
class TellLostPayments
{
    public function __construct(private readonly Service $service)
    {
    }

    public function execute(): void
    {
        $this->service->run();
    }
}
