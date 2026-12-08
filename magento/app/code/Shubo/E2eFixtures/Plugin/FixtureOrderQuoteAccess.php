<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Plugin;

use Magento\Quote\Api\ChangeQuoteControlInterface;
use Magento\Quote\Api\Data\CartInterface;
use Shubo\E2eFixtures\Model\OrderFixtures;

/**
 * P5-4: the control route `orders/place` saves a test customer's quote from a REST request no customer made, which
 * Magento's quote access check (`AccessChangeQuoteControl`, REST only) refuses. While OrderFixtures places its own
 * order, and only then, the check lets that quote through.
 */
class FixtureOrderQuoteAccess
{
    public function __construct(private readonly OrderFixtures $orders)
    {
    }

    public function afterIsAllowed(ChangeQuoteControlInterface $subject, bool $allowed, CartInterface $quote): bool
    {
        return $allowed || $this->orders->isPlacing($quote);
    }
}
