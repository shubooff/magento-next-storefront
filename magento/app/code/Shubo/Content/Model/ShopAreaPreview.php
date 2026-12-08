<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Catalog\Model\Product\Attribute\Source\Status;
use Magento\Catalog\Model\Product\Visibility;
use Magento\Catalog\Model\ResourceModel\Product\CollectionFactory as ProductCollectionFactory;
use Shubo\Content\Model\Admin\EntryLink;

/**
 * Where a shop area shows in a store view (spec 04, section 3.6): the store view's home page for the announcement
 * bar, the footer and the menu's extras; a product page (the store view's first enabled, visible product) for the
 * delivery note; the contact page (`/contact`, P5-9) for the contact details. Null without a storefront URL or a
 * product.
 */
class ShopAreaPreview
{
    public function __construct(
        private readonly EntryLink $entryLink,
        private readonly ProductCollectionFactory $products
    ) {
    }

    public function url(string $identifier, int $storeId): ?string
    {
        $base = $this->entryLink->storefrontUrl($storeId);
        if ($base !== null && $identifier === 'storefront-contact') {
            return $base . 'contact';
        }
        if ($base === null || !ShopAreas::isSlot($identifier) || $identifier !== 'storefront-delivery-note') {
            return ShopAreas::isSlot($identifier) ? $base : null;
        }
        $product = $this->products->create()
            ->setStoreId($storeId)
            ->addStoreFilter($storeId)
            ->addAttributeToSelect('url_key')
            ->addAttributeToFilter('status', Status::STATUS_ENABLED)
            ->addAttributeToFilter('visibility', ['in' => [Visibility::VISIBILITY_IN_CATALOG, Visibility::VISIBILITY_IN_SEARCH, Visibility::VISIBILITY_BOTH]])
            ->setOrder('entity_id', 'ASC')
            ->setPageSize(1)
            ->getFirstItem();
        $urlKey = (string) $product->getData('url_key');
        return $urlKey === '' ? null : $base . rawurlencode($urlKey);
    }
}
