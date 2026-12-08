<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Catalog\Api\CategoryRepositoryInterface;
use Magento\Catalog\Api\ProductRepositoryInterface;
use Magento\Catalog\Model\Category;
use Magento\Catalog\Model\ResourceModel\Category\CollectionFactory as CategoryCollectionFactory;
use Magento\Framework\Exception\LocalizedException;
use Magento\Store\Model\Store;

/**
 * The CMS content the storefront shows on catalogue pages (task P3-9, spec 04 section 2), for its browser tests:
 * the category `e2e`'s block (Magento's "CMS block" category setting, `landing_page`) with a product carousel, for
 * spec 04 checks 4, 5 and 9, and `E2E-VIRTUAL`'s content block (the `content_block` attribute of
 * Shubo_ContentGraphQl), for the product content block's check. Installed after the products, published only when
 * the tree differs, and assigned only when the assignment differs, so a second run changes nothing.
 */
class CmsContentFixtures
{
    public const CATEGORY_BLOCK = 'e2e-category-block';

    public const PRODUCT_BLOCK = 'e2e-product-block';

    /** An inactive block, `e2e/paging`'s: the category renders as if it had none (the block is not shown). */
    public const DISABLED_BLOCK = 'e2e-disabled-block';

    /** The fixture product whose `content_block` selects PRODUCT_BLOCK. */
    public const CONTENT_PRODUCT = 'E2E-VIRTUAL';

    /** @var string[] every block this class owns, for --remove */
    public const BLOCKS = [self::CATEGORY_BLOCK, self::PRODUCT_BLOCK, self::DISABLED_BLOCK];

    public function __construct(
        private readonly CmsInstaller $cms,
        private readonly CmsBlocksPage $references,
        private readonly CategoryRepositoryInterface $categoryRepository,
        private readonly CategoryCollectionFactory $categoryCollectionFactory,
        private readonly ProductRepositoryInterface $productRepository
    ) {
    }

    /**
     * The blocks' trees, references unresolved: the category block's carousel holds two paging products, which the
     * browser tests change through the control routes (a price for check 4, the status for check 5).
     *
     * @return array<string, array{title: string, tree: array<string, mixed>, active?: bool}>
     */
    public static function definitions(): array
    {
        return [
            self::CATEGORY_BLOCK => [
                'title' => 'E2E category block',
                'tree' => ['root' => ['props' => []], 'content' => [
                    ['type' => 'ProductCarousel', 'props' => [
                        'id' => 'e2e-category-carousel',
                        'heading' => 'E2E category block',
                        'products' => [['@product' => 'E2E-PAGE-01'], ['@product' => 'E2E-PAGE-02']],
                        'viewAll' => ['label' => '', 'link' => null],
                    ]],
                ]],
            ],
            self::DISABLED_BLOCK => [
                'title' => 'E2E disabled block',
                'active' => false,
                'tree' => ['root' => ['props' => []], 'content' => [
                    ['type' => 'Notice', 'props' => [
                        'id' => 'e2e-disabled',
                        'text' => 'E2E disabled block: never shown',
                        'action' => ['label' => '', 'link' => null],
                    ]],
                ]],
            ],
            self::PRODUCT_BLOCK => [
                'title' => 'E2E product block',
                'tree' => ['root' => ['props' => []], 'content' => [
                    ['type' => 'MediaText', 'props' => [
                        'id' => 'e2e-product-content',
                        'image' => null,
                        'imagePosition' => 'start',
                        'heading' => 'E2E product content block',
                        'text' => 'Written in the editor for E2E Virtual.',
                        'action' => ['label' => '', 'link' => null],
                    ]],
                ]],
            ],
        ];
    }

    /**
     * @param array<string, array<string, int>> $counts
     * @return array<string, array<string, int>>
     * @throws LocalizedException when a fixture the blocks refer to is missing
     */
    public function install(array $counts): array
    {
        $ids = [];
        foreach (self::definitions() as $identifier => $definition) {
            $id = 0;
            $counts = $this->cms->installBlock(
                $identifier,
                $definition['title'],
                $this->references->resolve($definition['tree']),
                $counts,
                $id,
                $definition['active'] ?? true
            );
            $ids[$identifier] = $id;
        }
        foreach (['e2e' => self::CATEGORY_BLOCK, 'e2e/paging' => self::DISABLED_BLOCK] as $path => $block) {
            $outcome = $this->assignCategoryBlock($path, $ids[$block]);
            $counts['cms assignment'][$outcome] = ($counts['cms assignment'][$outcome] ?? 0) + 1;
        }
        $outcome = $this->assignProductBlock(self::CONTENT_PRODUCT, $ids[self::PRODUCT_BLOCK]);
        $counts['cms assignment'][$outcome] = ($counts['cms assignment'][$outcome] ?? 0) + 1;
        return $counts;
    }

    /** @return string updated or unchanged */
    private function assignCategoryBlock(string $path, int $blockId): string
    {
        $id = $this->categoryCollectionFactory->create()
            ->setStoreId(Store::DEFAULT_STORE_ID)
            ->addAttributeToFilter('url_path', $path)
            ->getFirstItem()
            ->getId();
        if ($id === null) {
            throw new LocalizedException(__('The fixture category %1 is missing.', $path));
        }
        /** @var Category $category */
        $category = $this->categoryRepository->get((int) $id, 0);
        if ((int) $category->getData('landing_page') === $blockId
            && $category->getData('display_mode') === Category::DM_MIXED) {
            return 'unchanged';
        }
        $category->setStoreId(0);
        $category->setData('landing_page', $blockId);
        $category->setData('display_mode', Category::DM_MIXED);
        $this->categoryRepository->save($category);
        return 'updated';
    }

    /** @return string updated or unchanged */
    private function assignProductBlock(string $sku, int $blockId): string
    {
        $product = $this->productRepository->get($sku, true, 0, true);
        if ((int) $product->getData('content_block') === $blockId) {
            return 'unchanged';
        }
        $product->setStoreId(0);
        $product->setData('content_block', $blockId);
        $this->productRepository->save($product);
        return 'updated';
    }
}
