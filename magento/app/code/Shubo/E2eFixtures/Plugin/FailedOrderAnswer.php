<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Plugin;

use Magento\Framework\Exception\LocalizedException;
use Magento\Sales\Api\Data\OrderInterface;
use Magento\Sales\Api\OrderManagementInterface;
use Shubo\E2eFixtures\Model\FailedPlacement;

/**
 * While a test has set a cart's placement to fail once its order is saved (#74, FailedPlacement), Magento has the order
 * and answers an error, as when an observer after the placement throws. Every other order is untouched.
 */
class FailedOrderAnswer
{
    public function __construct(private readonly FailedPlacement $failed)
    {
    }

    /**
     * @throws LocalizedException
     * @SuppressWarnings(PHPMD.UnusedFormalParameter)
     */
    public function afterPlace(OrderManagementInterface $subject, OrderInterface $result): OrderInterface
    {
        if ($this->failed->take((int) $result->getQuoteId(), [FailedPlacement::SAVED]) !== null) {
            throw new LocalizedException(__('E2E: the order was saved, then refused.'));
        }
        return $result;
    }
}
