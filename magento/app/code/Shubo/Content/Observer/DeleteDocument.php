<?php
declare(strict_types=1);

namespace Shubo\Content\Observer;

use Magento\Cms\Api\Data\BlockInterface;
use Magento\Cms\Api\Data\PageInterface;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\Event\Observer;
use Magento\Framework\Event\ObserverInterface;
use Shubo\Content\Model\DocumentService;
use Shubo\Content\Model\EntityType;

/**
 * cms_page_delete_after and cms_block_delete_after: removes the deleted entity's document; its revisions follow
 * through the foreign key (spec 04, section 3.1). One table for two parents cannot have a foreign key to either.
 */
class DeleteDocument implements ObserverInterface
{
    public function __construct(private readonly ResourceConnection $resource)
    {
    }

    public function execute(Observer $observer): void
    {
        $object = $observer->getEvent()->getData('data_object');
        $type = match (true) {
            $object instanceof PageInterface => EntityType::Page,
            $object instanceof BlockInterface => EntityType::Block,
            default => null,
        };
        if ($type === null || !$object->getId()) {
            return;
        }
        $this->resource->getConnection()->delete($this->resource->getTableName(DocumentService::DOCUMENTS), [
            'entity_type = ?' => $type->value,
            'entity_id = ?' => (int) $object->getId(),
        ]);
    }
}
