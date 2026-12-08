<?php
declare(strict_types=1);

namespace Shubo\DemoContent\Model;

use Magento\Catalog\Model\ResourceModel\Category\CollectionFactory as CategoryCollectionFactory;
use Magento\Catalog\Model\ResourceModel\Product as ProductResource;
use Magento\Cms\Model\ResourceModel\Page\CollectionFactory as PageCollectionFactory;
use Magento\Framework\Exception\LocalizedException;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;

/**
 * Fills in a tree's reference markers with this database's IDs, as the editor's pickers store references (spec 04
 * section 4.3): `@product` (a SKU) becomes `{sku, id, name}`, `@category` (a URL path of the default store view)
 * `{uid, id, name, url_path}`, `@cms` (a page identifier) `{id, identifier, title}`.
 */
class References
{
    public function __construct(
        private readonly ProductResource $productResource,
        private readonly CategoryCollectionFactory $categoryCollectionFactory,
        private readonly PageCollectionFactory $pageCollectionFactory,
        private readonly StoreManagerInterface $storeManager
    ) {
    }

    /**
     * @param array<mixed> $node
     * @return array<mixed>
     * @throws LocalizedException when a referenced product, category or page is missing
     */
    public function resolve(array $node): array
    {
        foreach (['@product' => 'product', '@category' => 'category', '@cms' => 'page'] as $marker => $method) {
            if (isset($node[$marker])) {
                $value = $node[$marker];
                unset($node[$marker]);
                return $node + $this->$method($value);
            }
        }
        foreach ($node as $key => $value) {
            if (is_array($value)) {
                $node[$key] = $this->resolve($value);
            }
        }
        return $node;
    }

    /** @return array{sku: string, id: int, name: string} */
    private function product(string $sku): array
    {
        $id = (int) $this->productResource->getIdBySku($sku);
        if ($id === 0) {
            throw new LocalizedException(__('The demo content refers to the product %1, which is missing.', $sku));
        }
        $name = (string) $this->productResource->getAttributeRawValue($id, 'name', Store::DEFAULT_STORE_ID);
        return ['sku' => $sku, 'id' => $id, 'name' => $name];
    }

    /** @return array{uid: string, id: int, name: string, url_path: string} */
    private function category(string $path): array
    {
        $rootId = (int) $this->storeManager->getStore('default')->getRootCategoryId();
        $category = $this->categoryCollectionFactory->create()
            ->setStoreId(Store::DEFAULT_STORE_ID)
            ->addAttributeToSelect('name')
            ->addAttributeToFilter('url_path', $path)
            ->addFieldToFilter('path', ['like' => "1/$rootId/%"])
            ->getFirstItem();
        $id = (int) $category->getId();
        if ($id === 0) {
            throw new LocalizedException(__('The demo content refers to the category %1, which is missing.', $path));
        }
        return ['uid' => base64_encode((string) $id), 'id' => $id, 'name' => (string) $category->getName(),
            'url_path' => $path];
    }

    /** @return array{id: int, identifier: string, title: string} */
    private function page(string $identifier): array
    {
        $page = $this->pageCollectionFactory->create()
            ->addFieldToFilter('identifier', $identifier)
            ->getFirstItem();
        if ($page->getId() === null) {
            throw new LocalizedException(__('The demo content refers to the CMS page %1, which is missing.', $identifier));
        }
        return ['id' => (int) $page->getId(), 'identifier' => $identifier, 'title' => (string) $page->getTitle()];
    }
}
