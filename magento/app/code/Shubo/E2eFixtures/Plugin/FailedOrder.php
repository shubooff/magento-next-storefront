<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Plugin;

use Magento\Framework\Exception\LocalizedException;
use Magento\Sales\Model\Order;
use Shubo\E2eFixtures\Model\FailedPlacement;

/**
 * While a test has set a failed placement for a cart (#74, FailedPlacement), the order placed from it fails once its
 * payment was taken and every observer has run, and before it is saved. Every other order reads the flag once and is
 * untouched; there is no flag without a test's call behind the test token.
 */
class FailedOrder
{
    public function __construct(private readonly FailedPlacement $failed)
    {
    }

    /** @throws LocalizedException|\RuntimeException */
    public function afterPlace(Order $subject, mixed $result): mixed
    {
        $kinds = [FailedPlacement::REFUSED, FailedPlacement::CRASHED, FailedPlacement::KILLED];
        return match ($this->failed->take((int) $subject->getQuoteId(), $kinds)) {
            FailedPlacement::REFUSED => throw new LocalizedException(__('E2E: the order was refused.')),
            FailedPlacement::CRASHED => throw new \RuntimeException('E2E: the placement crashed.'),
            FailedPlacement::KILLED => $this->kill(),
            default => $result,
        };
    }

    /** As when the server runs out of memory: no error handler, no shutdown function and no transaction's end. */
    private function kill(): never
    {
        posix_kill((int) getmypid(), 9);
        exit(1);
    }
}
