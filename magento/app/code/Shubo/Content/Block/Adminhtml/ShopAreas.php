<?php
declare(strict_types=1);

namespace Shubo\Content\Block\Adminhtml;

use Magento\Backend\Block\Template;
use Magento\Backend\Block\Template\Context;
use Magento\Store\Api\Data\StoreInterface;
use Shubo\Content\Model\Action;
use Shubo\Content\Model\ContentStatus;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Model\ShopAreas as Areas;

/**
 * The Shop areas page (spec 04, section 3.6): per active store view, the five slots with their blocks, the one the
 * shop serves, the actions and a preview link.
 */
class ShopAreas extends Template
{
    protected $_template = 'Shubo_Content::shop-areas.phtml';

    public function __construct(
        Context $context,
        private readonly Areas $areas,
        private readonly \Shubo\Content\Model\ShopAreaPreview $preview,
        array $data = []
    ) {
        parent::__construct($context, $data);
    }

    /** @return StoreInterface[] */
    public function getStoreViews(): array
    {
        return $this->areas->storeViews();
    }

    /** @return array<int, array<string, array<string, mixed>>> */
    public function getAreas(): array
    {
        return $this->areas->all();
    }

    /** @return array<string, string> identifier => purpose */
    public function getSlots(): array
    {
        return Areas::SLOTS;
    }

    public function statusLabel(string $status): string
    {
        return ContentStatus::labels()[$status] ?? $status;
    }

    public function canEditVisually(): bool
    {
        return $this->_authorization->isAllowed(EntityType::Block->resource(Action::Edit));
    }

    public function editVisuallyUrl(int $blockId, int $storeId): string
    {
        return $this->getUrl('shubo_content/editor/launch', ['type' => EntityType::Block->urlName(), 'id' => $blockId, 'store' => $storeId]);
    }

    public function settingsUrl(int $blockId): string
    {
        return $this->getUrl('cms/block/edit', ['block_id' => $blockId]);
    }

    public function postUrl(string $action): string
    {
        return $this->getUrl('shubo_content/shopareas/' . $action);
    }

    public function previewUrl(string $identifier, int $storeId): ?string
    {
        return $this->preview->url($identifier, $storeId);
    }
}
