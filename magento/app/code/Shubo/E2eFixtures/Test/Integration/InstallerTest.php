<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Test\Integration;

use Magento\Catalog\Api\ProductRepositoryInterface;
use Magento\Catalog\Model\Product\Attribute\Source\Status;
use Magento\Catalog\Model\ResourceModel\Category\CollectionFactory as CategoryCollectionFactory;
use Magento\Catalog\Model\ResourceModel\Product as ProductResource;
use Magento\CatalogInventory\Api\StockRegistryInterface;
use Magento\Framework\App\Area;
use Magento\Framework\App\State;
use Magento\Framework\Exception\LocalizedException;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;
use Magento\TestFramework\Helper\Bootstrap;
use Magento\UrlRewrite\Model\UrlFinderInterface;
use Magento\UrlRewrite\Service\V1\Data\UrlRewrite;
use PHPUnit\Framework\TestCase;
use Magento\Framework\App\ResourceConnection;
use Shubo\Content\Model\DocumentService;
use Shubo\E2eFixtures\Model\CmsBlocksPage;
use Shubo\E2eFixtures\Model\CmsContentFixtures;
use Shubo\E2eFixtures\Model\CmsInstaller;
use Shubo\E2eFixtures\Model\Definition;
use Shubo\E2eFixtures\Model\Installer;

/**
 * Against the test database, which has the demo catalogue's attributes but not its products (spec 08, section 7.4).
 * The cache bridge is off, so these saves leave no tags in its outbox for Shubo_NextCache's own tests.
 *
 * @magentoAppArea adminhtml
 * @magentoDbIsolation disabled
 */
class InstallerTest extends TestCase
{
    private Installer $installer;

    protected function setUp(): void
    {
        $om = Bootstrap::getObjectManager();
        try {
            $om->get(State::class)->setAreaCode(Area::AREA_ADMINHTML);
        } catch (LocalizedException) {
            // Already set.
        }
        $om->get(StoreManagerInterface::class)->setCurrentStore(Store::ADMIN_CODE);
        $this->installer = $om->create(Installer::class);
    }

    /**
     * @magentoConfigFixture default/shubo_nextcache/general/enabled 0
     */
    // Shubo_NextCache's worker test maps cat_p_<id> to SKUs and expects no products in this database.
    public static function tearDownAfterClass(): void
    {
        Bootstrap::getObjectManager()->get(StoreManagerInterface::class)->setCurrentStore(Store::ADMIN_CODE);
        Bootstrap::getObjectManager()->create(Installer::class)->remove();
    }

    public function testASecondInstallChangesNothingAndResetRestoresPriceAndStock(): void
    {
        $this->installer->install();
        $second = $this->installer->install();
        $this->assertSame(
            ['category', 'product', 'rewrite', 'cms page', 'cms tree', 'cms block', 'cms block tree', 'cms assignment',
                'customer', 'coupon', 'cart', 'order'],
            array_keys($second)
        );
        foreach ($second as $kind => $outcomes) {
            if ($kind === 'cart') {
                // The board carts hold the demo catalogue's products, which this database may not have.
                $this->assertSame([], array_diff(array_keys($outcomes), ['unchanged', 'missing']), 'cart on the second run');
                continue;
            }
            $this->assertSame(['unchanged'], array_keys($outcomes), "$kind on the second run");
        }
        $this->assertSame(count(Definition::products()), $second['product']['unchanged']);

        $om = Bootstrap::getObjectManager();
        $repository = $om->get(ProductRepositoryInterface::class);
        $product = $repository->get('E2E-SIMPLE', true, 0, true);
        $product->setPrice(99.0);
        $this->installer->setStock($product, 0);
        $repository->save($product);

        $this->assertSame(['E2E-SIMPLE'], $this->installer->reset());
        $this->assertEqualsWithDelta(25.0, (float) $repository->get('E2E-SIMPLE', false, 0, true)->getPrice(), 0.001);
        $stock = $om->get(StockRegistryInterface::class)->getStockItemBySku('E2E-SIMPLE');
        $this->assertSame(100.0, (float) $stock->getQty());
        $this->assertTrue((bool) $stock->getIsInStock());
        $this->assertSame([], $this->installer->reset());

        // A product a test disabled (spec 04 check 5) is enabled again.
        $product = $repository->get('E2E-PAGE-02', true, 0, true);
        $product->setStatus(Status::STATUS_DISABLED);
        $repository->save($product);
        $this->assertSame(['E2E-PAGE-02'], $this->installer->reset());
        $this->assertSame(Status::STATUS_ENABLED, (int) $repository->get('E2E-PAGE-02', false, 0, true)->getStatus());
        // So is a parent without stock of its own.
        $parent = $repository->get('E2E-CONFIG', true, 0, true);
        $parent->setStatus(Status::STATUS_DISABLED);
        $repository->save($parent);
        $this->assertSame(['E2E-CONFIG'], $this->installer->reset());
        $this->assertSame(Status::STATUS_ENABLED, (int) $repository->get('E2E-CONFIG', false, 0, true)->getStatus());
        $this->assertSame([], $this->installer->reset());

        $this->assertFalse((bool) $om->get(StockRegistryInterface::class)->getStockItemBySku('E2E-SOLDOUT')->getIsInStock());
    }

    /**
     * @magentoConfigFixture default/shubo_nextcache/general/enabled 0
     */
    public function testTheCmsPagesArePublishedAndADraftIsReplaced(): void
    {
        $this->installer->install();
        $om = Bootstrap::getObjectManager();
        $page = $om->get(CmsInstaller::class)->find('e2e-cms');
        $this->assertNotNull($page);
        $this->assertTrue((bool) $page->isActive());
        $db = $om->get(ResourceConnection::class)->getConnection();
        $documents = $om->get(ResourceConnection::class)->getTableName(DocumentService::DOCUMENTS);
        $where = ['entity_type = ?' => 'cms_page', 'entity_id = ?' => (int) $page->getId()];
        $row = fn (): array => $db->fetchRow(
            $db->select()->from($documents)->where('entity_type = ?', 'cms_page')->where('entity_id = ?', (int) $page->getId())
        );
        $json = Definition::cmsJson(Definition::CMS_PAGES['e2e-cms']['tree']);
        $this->assertStringContainsString('"root":{"props":{}}', $json);
        $first = $row();
        $this->assertSame($json, $first['published_json']);
        $this->assertNull($first['draft_json']);

        // An editor's draft (or another publish) is replaced by the definition's tree on the next run.
        $db->update($documents, ['draft_json' => '{"root":{"props":{}},"content":[]}'], $where);
        // e2e-cms is published again; e2e-cms-blocks is unchanged.
        $this->assertSame(['published' => 1, 'unchanged' => 1], $this->installer->install()['cms tree']);
        $second = $row();
        $this->assertNull($second['draft_json']);
        $this->assertSame($json, $second['published_json']);
        $this->assertGreaterThan((int) $first['lock_version'], (int) $second['lock_version']);
        $this->assertNotSame($first['published_revision_id'], $second['published_revision_id']);
        $this->assertSame(['unchanged' => 2], $this->installer->install()['cms tree']);
    }

    /**
     * @magentoConfigFixture default/shubo_nextcache/general/enabled 0
     */
    public function testTheBlocksPageReferencesThisDatabasesFixtures(): void
    {
        $this->installer->install();
        $om = Bootstrap::getObjectManager();
        $cms = $om->get(CmsInstaller::class);
        $page = $cms->find(CmsBlocksPage::IDENTIFIER);
        $this->assertNotNull($page);
        $this->assertSame(CmsBlocksPage::TITLE, $page->getTitle());
        $resource = $om->get(ResourceConnection::class);
        $db = $resource->getConnection();
        $json = (string) $db->fetchOne($db->select()
            ->from($resource->getTableName(DocumentService::DOCUMENTS), ['published_json'])
            ->where('entity_type = ?', 'cms_page')->where('entity_id = ?', (int) $page->getId()));
        $this->assertStringNotContainsString('"@', $json);
        $tree = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        $props = array_column(array_column($tree['content'], 'props'), null, 'id');

        $simple = (int) $om->get(ProductResource::class)->getIdBySku('E2E-SIMPLE');
        $this->assertSame(
            ['kind' => 'product', 'sku' => 'E2E-SIMPLE', 'id' => $simple, 'name' => 'E2E Simple'],
            $props['acc-hero']['secondary']['link']
        );
        $types = $props['acc-hero']['primary']['link'];
        $this->assertSame(['kind', 'uid', 'id', 'name', 'url_path'], array_keys($types));
        $this->assertSame(base64_encode((string) $types['id']), $types['uid']);
        $this->assertSame(['E2E product types', 'e2e/types'], [$types['name'], $types['url_path']]);
        $this->assertSame(
            ['E2E-SIMPLE', 'E2E-CONFIG', 'E2E-NO-SUCH-SKU', 'E2E-BUNDLE'],
            array_column($props['acc-carousel']['products'], 'sku')
        );
        $this->assertSame(CmsBlocksPage::MISSING_PRODUCT, $props['acc-carousel']['products'][2]);
        $this->assertSame('e2e/paging', $props['acc-grid-category']['category'][0]['url_path']);
        $this->assertSame(
            ['kind' => 'cms', 'id' => (int) $cms->find('e2e-cms')->getId(), 'identifier' => 'e2e-cms',
                'title' => 'E2E CMS page'],
            $props['acc-media-text']['action']['link']
        );
    }

    /**
     * @magentoConfigFixture default/shubo_nextcache/general/enabled 0
     */
    public function testTheCategoryAndProductBlocksArePublishedAndAssigned(): void
    {
        $this->installer->install();
        $om = Bootstrap::getObjectManager();
        $cms = $om->get(CmsInstaller::class);
        $categoryBlock = $cms->findBlock(CmsContentFixtures::CATEGORY_BLOCK);
        $productBlock = $cms->findBlock(CmsContentFixtures::PRODUCT_BLOCK);
        $this->assertNotNull($categoryBlock);
        $this->assertNotNull($productBlock);
        $this->assertTrue((bool) $categoryBlock->isActive());

        $resource = $om->get(ResourceConnection::class);
        $db = $resource->getConnection();
        $json = (string) $db->fetchOne($db->select()
            ->from($resource->getTableName(DocumentService::DOCUMENTS), ['published_json'])
            ->where('entity_type = ?', 'cms_block')->where('entity_id = ?', (int) $categoryBlock->getId()));
        $tree = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        $products = $tree['content'][0]['props']['products'];
        $page01 = (int) $om->get(ProductResource::class)->getIdBySku('E2E-PAGE-01');
        $this->assertSame(['sku' => 'E2E-PAGE-01', 'id' => $page01, 'name' => 'E2E Paging 01'], $products[0]);

        $category = $om->get(CategoryCollectionFactory::class)->create()->setStoreId(0)
            ->addAttributeToSelect(['landing_page', 'display_mode'])
            ->addAttributeToFilter('url_path', 'e2e')->getFirstItem();
        $this->assertSame((int) $categoryBlock->getId(), (int) $category->getData('landing_page'));
        $this->assertSame('PRODUCTS_AND_PAGE', $category->getData('display_mode'));
        $product = $om->get(ProductRepositoryInterface::class)->get(CmsContentFixtures::CONTENT_PRODUCT, false, 0, true);
        $this->assertSame((int) $productBlock->getId(), (int) $product->getData('content_block'));

        // `e2e/paging`'s block is inactive: the storefront shows no block there (the listing as usual).
        $disabled = $cms->findBlock(CmsContentFixtures::DISABLED_BLOCK);
        $this->assertNotNull($disabled);
        $this->assertFalse((bool) $disabled->isActive());
        $paging = $om->get(CategoryCollectionFactory::class)->create()->setStoreId(0)
            ->addAttributeToSelect('landing_page')
            ->addAttributeToFilter('url_path', 'e2e/paging')->getFirstItem();
        $this->assertSame((int) $disabled->getId(), (int) $paging->getData('landing_page'));

        $second = $this->installer->install();
        $this->assertSame(['unchanged' => 3], $second['cms assignment']);
        $this->assertSame(['unchanged' => 3], $second['cms block tree']);
    }

    /**
     * @magentoConfigFixture default/shubo_nextcache/general/enabled 0
     */
    public function testTheRewritesExist(): void
    {
        $this->installer->install();
        $finder = Bootstrap::getObjectManager()->get(UrlFinderInterface::class);
        foreach (Definition::REWRITES as $requestPath => $r) {
            $rewrite = $finder->findOneByData([UrlRewrite::REQUEST_PATH => $requestPath, UrlRewrite::STORE_ID => 1]);
            $this->assertNotNull($rewrite, $requestPath);
            $this->assertSame($r['target'], $rewrite->getTargetPath());
            $this->assertSame($r['code'], (int) $rewrite->getRedirectType());
        }
    }
}
