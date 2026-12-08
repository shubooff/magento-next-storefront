<?php
declare(strict_types=1);

namespace Shubo\Content\Observer;

use Magento\Cms\Model\Block;
use Magento\Framework\Event\Observer;
use Magento\Framework\Event\ObserverInterface;
use Magento\Framework\Exception\LocalizedException;
use Shubo\Content\Model\ShopAreas;

/**
 * In the admin, a slot block keeps its identifier, and the last block of its identifier serving an active store view
 * is not deleted, singly or by mass action, nor saved for other store views (spec 04, section 3.6; D-114): the admin
 * says why. Installers and tests,
 * which run outside the admin area, are not stopped.
 */
class ProtectSlotBlock implements ObserverInterface
{
    public function __construct(private readonly ShopAreas $areas)
    {
    }

    /**
     * @throws LocalizedException
     */
    public function execute(Observer $observer): void
    {
        $block = $observer->getEvent()->getData('object');
        if (!$block instanceof Block || !$block->getId()) {
            return;
        }
        $delete = $observer->getEvent()->getName() === 'cms_block_delete_before';
        $stores = $block->getData('store_id') ?? $block->getData('stores');
        $refusal = $this->areas->refusal(
            (int) $block->getId(),
            $delete ? null : (string) $block->getData('identifier'),
            $delete,
            $delete || $stores === null ? null : array_map('intval', (array) $stores)
        );
        if ($refusal !== null) {
            throw new LocalizedException(__($refusal));
        }
    }
}
