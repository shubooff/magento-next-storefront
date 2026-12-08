<?php
declare(strict_types=1);

namespace Shubo\Content\Ui\Component\Listing\Column;

use Magento\Backend\Model\UrlInterface;
use Magento\Framework\AuthorizationInterface;
use Magento\Framework\Escaper;
use Magento\Framework\View\Element\UiComponent\ContextInterface;
use Magento\Framework\View\Element\UiComponentFactory;
use Magento\Store\Api\Data\StoreInterface;
use Shubo\Content\Model\Admin\EntryLink;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Model\ServedBlock;
use Shubo\Content\Model\ShopAreaPreview;
use Shubo\Content\Model\ShopAreas;

/**
 * The Blocks list's row actions. "View on shop" is for a slot block that serves the store view, at its Shop areas
 * preview (spec 04, section 3.6), as Shop areas offers it; a disabled or outranked slot block, and any other block,
 * has none.
 */
class BlockActions extends ContentActions
{
    public function __construct(
        ContextInterface $context,
        UiComponentFactory $uiComponentFactory,
        UrlInterface $urlBuilder,
        AuthorizationInterface $authorization,
        EntryLink $entryLink,
        Escaper $escaper,
        private readonly ShopAreaPreview $preview,
        private readonly ServedBlock $servedBlock,
        array $components = [],
        array $data = []
    ) {
        parent::__construct($context, $uiComponentFactory, $urlBuilder, $authorization, $entryLink, $escaper, $components, $data);
    }

    protected function type(): EntityType
    {
        return EntityType::Block;
    }

    protected function coreRoute(): string
    {
        return 'cms/block';
    }

    protected function viewUrl(array $item, StoreInterface $store): ?string
    {
        $identifier = (string) ($item['identifier'] ?? '');
        if (!ShopAreas::isSlot($identifier)
            || $this->servedBlock->id($identifier, (int) $store->getId()) !== (int) ($item['block_id'] ?? 0)) {
            return null;
        }
        return $this->preview->url($identifier, (int) $store->getId());
    }
}
