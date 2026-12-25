<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Catalog\Model\Category;
use Magento\Catalog\Model\Product\Attribute\Source\Status;
use Magento\Catalog\Model\Product\Visibility;
use Magento\Catalog\Model\ResourceModel\Category\CollectionFactory as CategoryCollectionFactory;
use Magento\Catalog\Model\ResourceModel\Product\CollectionFactory as ProductCollectionFactory;
use Magento\Eav\Model\Entity\Collection\AbstractCollection;
use Magento\Store\Model\StoreManagerInterface;
use Shubo\Content\Model\Data\BlockUse;

/**
 * The pages of the current store that show a block, for the editor to draw it on one (#354): enabled categories
 * of the store's tree outside the "Products only" mode, which shows no block, and enabled products of its website
 * with a page of their own. `BlockUsage` instead counts every category and product that selects one, anywhere.
 */
class BlockPlaces
{
    public function __construct(
        private readonly StoreManagerInterface $stores,
        private readonly CategoryCollectionFactory $categories,
        private readonly ProductCollectionFactory $products
    ) {
    }

    /**
     * @return BlockUse[] the categories, then the products; a kind that shows it nowhere is left out
     */
    public function of(int $blockId): array
    {
        $store = $this->stores->getStore();
        // "left": a value set for the store alone has no default row to join.
        $categories = $this->categories->create()
            ->setStoreId((int) $store->getId())
            ->addAttributeToFilter('landing_page', $blockId, 'left')
            ->addAttributeToFilter('is_active', 1, 'left')
            ->addAttributeToFilter(
                [
                    ['attribute' => 'display_mode', 'null' => true],
                    ['attribute' => 'display_mode', 'neq' => Category::DM_PRODUCT],
                ],
                null,
                'left'
            )
            ->addFieldToFilter('path', ['like' => Category::TREE_ROOT_ID . '/' . $store->getRootCategoryId() . '/%']);
        $products = $this->products->create()
            ->addStoreFilter($store)
            ->addAttributeToFilter('content_block', $blockId, 'left')
            ->addAttributeToFilter('status', Status::STATUS_ENABLED, 'left')
            ->addAttributeToFilter('visibility', ['neq' => Visibility::VISIBILITY_NOT_VISIBLE], 'left');
        return array_values(array_filter([$this->use('category', $categories), $this->use('product', $products)]));
    }

    private function use(string $kind, AbstractCollection $collection): ?BlockUse
    {
        $count = $collection->getSize();
        if ($count === 0) {
            return null;
        }
        $collection->addAttributeToSelect('name')->addAttributeToSort('name')->setPageSize(BlockUsage::NAMES);
        return new BlockUse(
            $kind,
            $count,
            array_map(static fn ($item): string => (string) $item->getName(), array_values($collection->getItems()))
        );
    }
}
