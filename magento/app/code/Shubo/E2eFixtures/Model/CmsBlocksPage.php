<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Catalog\Model\ResourceModel\Category\CollectionFactory as CategoryCollectionFactory;
use Magento\Catalog\Model\ResourceModel\Product as ProductResource;
use Magento\Framework\Exception\LocalizedException;
use Magento\Store\Model\Store;

/**
 * The CMS page `e2e-cms-blocks` (task P3-6, spec 04 section 4.4): one acceptance example of each storefront block and
 * of each option of #332, with the fixtures' products and categories. Its tree is the same as the storefront's
 * `tests/fixtures/cms/acceptance-tree.ts`; a reference is written in the template as `@product` (a SKU), `@category`
 * (a URL path) or `@cms` (a page identifier) and filled in at install with this database's IDs, as the editor's
 * pickers would store it (spec 04 section 4.3). The template's other values are written as they are.
 */
class CmsBlocksPage
{
    public const IDENTIFIER = 'e2e-cms-blocks';

    public const TITLE = 'E2E CMS blocks';

    /** A product reference that no product has: the blocks drop it at render (spec 04 section 4.3). */
    public const MISSING_PRODUCT = ['sku' => 'E2E-NO-SUCH-SKU', 'id' => 999999, 'name' => 'A product that was deleted'];

    private const IMAGE = [
        'path' => 'wysiwyg/storefront/e2e/linen-edit.png',
        'width' => 800,
        'height' => 1000,
        'alt' => 'A floral scarf',
    ];

    public function __construct(
        private readonly ProductResource $productResource,
        private readonly CategoryCollectionFactory $categoryCollectionFactory,
        private readonly CmsInstaller $cms
    ) {
    }

    /**
     * The tree with its references filled in.
     *
     * @return array<string, mixed>
     * @throws LocalizedException when a referenced fixture is missing
     */
    public function tree(): array
    {
        return $this->resolve(self::template());
    }

    /**
     * The tree as written, references unresolved.
     *
     * @return array<string, mixed>
     */
    public static function template(): array
    {
        $types = ['@category' => 'e2e/types'];
        $paging = ['@category' => 'e2e/paging'];
        return [
            'root' => ['props' => []],
            'content' => [
                ['type' => 'UspBar', 'props' => ['id' => 'acc-usp', 'items' => [
                    ['icon' => 'truck', 'text' => 'Free delivery over $100'],
                    ['icon' => 'return', 'text' => '30-day returns'],
                    ['icon' => 'lock', 'text' => 'Secure payment'],
                ]]],
                ['type' => 'Hero', 'props' => [
                    'id' => 'acc-hero',
                    'eyebrow' => 'Collection',
                    'title' => 'The Linen Edit',
                    'subtitle' => 'Dresses, shirts and trousers in linen, cut for warm days.',
                    'image' => self::IMAGE,
                    'primary' => ['label' => 'Shop the types', 'link' => ['kind' => 'category'] + $types],
                    'secondary' => ['label' => 'See the simple product',
                        'link' => ['kind' => 'product', '@product' => 'E2E-SIMPLE']],
                    'video' => ['path' => 'wysiwyg/storefront/e2e/hero-loop.webm'],
                    'wordsSide' => 'end',
                ]],
                ['type' => 'CategoryTiles', 'props' => [
                    'id' => 'acc-tiles',
                    'heading' => 'Shop by category',
                    'categories' => [$types, $paging],
                ]],
                ['type' => 'BrandStrip', 'props' => ['id' => 'acc-brand-strip', 'heading' => 'Our brands']],
                ['type' => 'ProductCarousel', 'props' => [
                    'id' => 'acc-carousel',
                    'heading' => 'New in',
                    'products' => [
                        ['@product' => 'E2E-SIMPLE'],
                        ['@product' => 'E2E-CONFIG'],
                        self::MISSING_PRODUCT,
                        ['@product' => 'E2E-BUNDLE'],
                    ],
                    'viewAll' => ['label' => 'View all', 'link' => ['kind' => 'url', 'url' => '/e2e/types']],
                    'perRow' => 5,
                ]],
                ['type' => 'Banner', 'props' => [
                    'id' => 'acc-banner',
                    'heading' => 'Sale',
                    'text' => 'Up to 40% off selected styles, while stock lasts.',
                    'action' => ['label' => 'Shop the sale', 'link' => ['kind' => 'url', 'url' => '/e2e/paging']],
                    'tone' => 'signal',
                ]],
                ['type' => 'MediaText', 'props' => [
                    'id' => 'acc-media-text',
                    'image' => self::IMAGE,
                    'imagePosition' => 'end',
                    'heading' => 'Studio: alterations and styling',
                    'text' => "Have a hem taken up, or book an hour with a stylist.\n\nBoth are booked like any product.",
                    'action' => ['label' => 'Visit the studio', 'link' => ['kind' => 'cms', '@cms' => 'e2e-cms']],
                ]],
                ['type' => 'ProductGrid', 'props' => [
                    'id' => 'acc-grid-category',
                    'heading' => 'From the paging category',
                    'source' => 'category',
                    'products' => [],
                    'category' => [$paging],
                    'sort' => 'price-desc',
                    'count' => 4,
                    'perRow' => 3,
                ]],
                ['type' => 'ProductGrid', 'props' => [
                    'id' => 'acc-grid-products',
                    'heading' => 'Picked for you',
                    'source' => 'products',
                    'products' => [['@product' => 'E2E-VIRTUAL'], ['@product' => 'E2E-DOWNLOAD']],
                    'category' => [],
                    'sort' => 'position',
                    'count' => 8,
                ]],
                ['type' => 'RichText', 'props' => [
                    'id' => 'acc-rich-text',
                    'body' => '<h2>Delivery</h2><p>We deliver in <strong>two to four</strong> working days.</p>'
                        . '<script>window.richTextScript = true</script>',
                ]],
                ['type' => 'SpecTable', 'props' => [
                    'id' => 'acc-spec-table',
                    'heading' => 'Size guide',
                    'caption' => 'Measurements in centimetres.',
                    'columns' => [['label' => 'Size'], ['label' => 'Bust'], ['label' => 'Waist']],
                    'rows' => [
                        ['cells' => [['value' => 'XS'], ['value' => '80'], ['value' => '62']]],
                        ['cells' => [['value' => 'S'], ['value' => '84'], ['value' => '66']]],
                    ],
                ]],
                ['type' => 'Faq', 'props' => [
                    'id' => 'acc-faq',
                    'heading' => 'Questions',
                    'items' => [
                        ['question' => 'How long does delivery take?', 'answer' => 'Two to four working days.'],
                        ['question' => 'Can I change my order?', 'answer' => 'Yes, until it ships.'],
                    ],
                ]],
                ['type' => 'Video', 'props' => [
                    'id' => 'acc-video',
                    'title' => 'How our linen is made',
                    'provider' => 'youtube',
                    'videoId' => 'aqz-KE-bpKQ',
                    'poster' => self::IMAGE,
                    'anchor' => 'linen-film',
                ]],
                ['type' => 'Image', 'props' => [
                    'id' => 'acc-image',
                    'image' => self::IMAGE,
                    'caption' => 'Linen from the spring edit.',
                    'link' => ['kind' => 'category'] + $types,
                ]],
                ['type' => 'Promo', 'props' => [
                    'id' => 'acc-promo',
                    'image' => self::IMAGE,
                    'label' => 'See the simple product up close',
                    'link' => ['kind' => 'product', '@product' => 'E2E-SIMPLE'],
                    'category' => [],
                ]],
                ['type' => 'LinkList', 'props' => [
                    'id' => 'acc-link-list',
                    'heading' => 'On this page',
                    'links' => [
                        ['label' => 'Delivery times', 'link' => ['kind' => 'url', 'url' => '#delivery']],
                        ['label' => 'All the types', 'link' => ['kind' => 'category'] + $types],
                        ['label' => 'About the shop', 'link' => ['kind' => 'cms', '@cms' => 'e2e-cms']],
                    ],
                    'category' => [],
                ]],
                ['type' => 'Notice', 'props' => [
                    'id' => 'acc-notice',
                    'text' => 'Orders ship in two days.',
                    'action' => ['label' => 'See the paging category',
                        'link' => ['kind' => 'url', 'url' => '/e2e/paging']],
                ]],
                ['type' => 'Columns', 'props' => [
                    'id' => 'acc-columns',
                    'layout' => 'halves',
                    'gap' => 'l',
                    'align' => 'center',
                    'first' => [['type' => 'RichText', 'props' => ['id' => 'acc-column-start',
                        'body' => '<p>Left column text.</p>', 'anchor' => 'left-column']]],
                    'second' => [['type' => 'RichText', 'props' => ['id' => 'acc-column-end',
                        'body' => '<p>Right column text.</p>']]],
                    'third' => [],
                ]],
            ],
        ];
    }

    /**
     * A tree, or any part of one, with its `@product`, `@category` and `@cms` markers filled in with this database's
     * IDs (CmsContentFixtures' blocks use it too).
     *
     * @param array<mixed> $node
     * @return array<mixed>
     * @throws LocalizedException when a referenced fixture is missing
     */
    public function resolve(array $node): array
    {
        if (isset($node['@product'])) {
            $sku = $node['@product'];
            unset($node['@product']);
            return $node + $this->product($sku);
        }
        if (isset($node['@category'])) {
            $path = $node['@category'];
            unset($node['@category']);
            return $node + $this->category($path);
        }
        if (isset($node['@cms'])) {
            $identifier = $node['@cms'];
            unset($node['@cms']);
            return $node + $this->page($identifier);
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
            throw new LocalizedException(__('The fixture product %1 is missing.', $sku));
        }
        $name = (string) $this->productResource->getAttributeRawValue($id, 'name', Store::DEFAULT_STORE_ID);
        return ['sku' => $sku, 'id' => $id, 'name' => $name];
    }

    /** @return array{uid: string, id: int, name: string, url_path: string} */
    private function category(string $path): array
    {
        $category = $this->categoryCollectionFactory->create()
            ->setStoreId(Store::DEFAULT_STORE_ID)
            ->addAttributeToSelect('name')
            ->addAttributeToFilter('url_path', $path)
            ->getFirstItem();
        $id = (int) $category->getId();
        if ($id === 0) {
            throw new LocalizedException(__('The fixture category %1 is missing.', $path));
        }
        return ['uid' => base64_encode((string) $id), 'id' => $id, 'name' => (string) $category->getName(),
            'url_path' => $path];
    }

    /** @return array{id: int, identifier: string, title: string} */
    private function page(string $identifier): array
    {
        $page = $this->cms->find($identifier);
        if ($page === null) {
            throw new LocalizedException(__('The fixture CMS page %1 is missing.', $identifier));
        }
        return ['id' => (int) $page->getId(), 'identifier' => $identifier, 'title' => (string) $page->getTitle()];
    }
}
