<?php
declare(strict_types=1);

namespace Shubo\Content\Observer;

use Magento\Cms\Model\Block;
use Magento\Cms\Model\Page;
use Magento\Framework\Event\Observer;
use Magento\Framework\Event\ObserverInterface;
use Shubo\Content\Model\Admin\SavedEntities;
use Shubo\Content\Model\EntityType;

/** Records the ID of a page or block saved in the admin, for "Save and edit visually". */
class RecordSavedEntity implements ObserverInterface
{
    public function __construct(private readonly SavedEntities $saved)
    {
    }

    public function execute(Observer $observer): void
    {
        $object = $observer->getEvent()->getData('object');
        if ($object instanceof Page && $object->getId()) {
            $this->saved->record(EntityType::Page, (int) $object->getId());
        } elseif ($object instanceof Block && $object->getId()) {
            $this->saved->record(EntityType::Block, (int) $object->getId());
        }
    }
}
