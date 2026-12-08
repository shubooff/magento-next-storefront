<?php
declare(strict_types=1);

namespace Shubo\ContentGraphQl\Test\Integration;

use Laminas\Http\Headers;
use Magento\Catalog\Model\Product;
use Magento\Catalog\Test\Fixture\Product as ProductFixture;
use Magento\Cms\Model\Block;
use Magento\Cms\Model\Page;
use Magento\Cms\Test\Fixture\Block as BlockFixture;
use Magento\Cms\Test\Fixture\Page as PageFixture;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\App\Request\Http;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\GraphQl\Schema\Type\TypeRegistry;
use Magento\Framework\ObjectManagerInterface;
use Magento\GraphQl\Controller\GraphQl;
use Magento\Store\Model\ScopeInterface;
use Magento\TestFramework\Helper\Bootstrap;
use Magento\User\Model\User;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Model\CmsEntities;
use Shubo\Content\Model\DocumentService;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Test\Integration\Support\ContentFixtures;
use Shubo\Content\Test\Integration\Support\RecordingEventManager;
use Shubo\ContentGraphQl\Setup\Patch\Data\AddContentBlockAttribute;

/**
 * The published tree through `cmsPage`, `cmsBlocks`, `route` and `ProductInterface.content_block`, through Magento's
 * GraphQL controller (spec 04, section 3.2): each answers the published tree and never a draft, and null for a page
 * or block that was never published.
 *
 * @magentoAppArea graphql
 * @magentoDbIsolation enabled
 */
class PublishedTreeTest extends TestCase
{
    private const TREE_FIELDS = 'blocks_json blocks_version blocks_revision updated_at';

    private ObjectManagerInterface $om;
    private ContentFixtures $fixtures;
    private DocumentService $service;
    private User $admin;

    protected function setUp(): void
    {
        $this->om = Bootstrap::getObjectManager();
        $this->fixtures = new ContentFixtures();
        // The publish's cache clean is recorded, not sent to the cache bridge's queue.
        $entities = $this->om->create(CmsEntities::class, ['eventManager' => new RecordingEventManager()]);
        $this->service = $this->om->create(DocumentService::class, ['entities' => $entities]);
        $this->admin = $this->fixtures->admin(ContentFixtures::ALL);
    }

    public function testCmsPageAnswersThePublishedTreeAndNotTheDraftAfterIt(): void
    {
        $page = $this->page();
        $id = (int) $page->getId();
        $this->publish(EntityType::Page, $id, ContentFixtures::tree('Live'), 3);
        $this->draft(EntityType::Page, $id, ContentFixtures::tree('Draft'), 4);

        $answer = $this->query(sprintf(
            '{ cmsPage(identifier: "%s") { identifier page_id %s } }',
            $page->getIdentifier(),
            self::TREE_FIELDS
        ));

        $cmsPage = $answer['data']['cmsPage'];
        $this->assertSame($id, $cmsPage['page_id']);
        $this->assertSame(ContentFixtures::tree('Live'), $cmsPage['blocks_json']);
        $this->assertSame(3, $cmsPage['blocks_version']);
        $this->assertSame(1, $cmsPage['blocks_revision']);
        $this->assertMatchesRegularExpression('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/', $cmsPage['updated_at']);
    }

    public function testCmsPageWithOnlyADraftAnswersNoTree(): void
    {
        $page = $this->page();
        $this->draft(EntityType::Page, (int) $page->getId(), ContentFixtures::tree('Draft'));

        $cmsPage = $this->query(sprintf(
            '{ cmsPage(identifier: "%s") { page_id %s } }',
            $page->getIdentifier(),
            self::TREE_FIELDS
        ))['data']['cmsPage'];

        $this->assertSame((int) $page->getId(), $cmsPage['page_id']);
        $this->assertSame(
            ['blocks_json' => null, 'blocks_version' => null, 'blocks_revision' => null, 'updated_at' => null],
            array_diff_key($cmsPage, ['page_id' => 0])
        );
    }

    public function testCmsPageWithoutADocumentAnswersNoTree(): void
    {
        $page = $this->page();
        $cmsPage = $this->query(sprintf('{ cmsPage(identifier: "%s") { page_id blocks_json } }', $page->getIdentifier()))
            ['data']['cmsPage'];
        $this->assertSame(['page_id' => (int) $page->getId(), 'blocks_json' => null], $cmsPage);
    }

    public function testRouteAnswersThePublishedTreeOfACmsPage(): void
    {
        $page = $this->page();
        $id = (int) $page->getId();
        $this->publish(EntityType::Page, $id, ContentFixtures::tree('First'));
        $this->publish(EntityType::Page, $id, ContentFixtures::tree('Second'));
        $this->draft(EntityType::Page, $id, ContentFixtures::tree('Draft'));

        $answer = $this->query(sprintf(
            '{ route(url: "%s") { __typename type ... on CmsPage { identifier page_id %s } } }',
            $page->getIdentifier(),
            self::TREE_FIELDS
        ));

        $this->assertArrayNotHasKey('errors', $answer);
        $route = $answer['data']['route'];
        $this->assertSame('CMS_PAGE', $route['type']);
        $this->assertSame($id, $route['page_id']);
        $this->assertSame(ContentFixtures::tree('Second'), $route['blocks_json']);
        $this->assertSame(2, $route['blocks_revision']);
    }

    public function testALaterRequestInTheSameProcessSeesTheNextPublish(): void
    {
        $page = $this->page();
        $id = (int) $page->getId();
        $query = sprintf('{ cmsPage(identifier: "%s") { blocks_json blocks_revision } }', $page->getIdentifier());
        $this->publish(EntityType::Page, $id, ContentFixtures::tree('First'));
        $this->assertSame(1, $this->query($query)['data']['cmsPage']['blocks_revision']);

        $this->publish(EntityType::Page, $id, ContentFixtures::tree('Second'));

        $this->assertSame(
            ['blocks_json' => ContentFixtures::tree('Second'), 'blocks_revision' => 2],
            $this->query($query)['data']['cmsPage']
        );
    }

    public function testCmsBlocksAnswerEachBlocksPublishedTreeAndNoDraft(): void
    {
        $published = $this->block();
        $draftOnly = $this->block();
        $plain = $this->block();
        $this->publish(EntityType::Block, (int) $published->getId(), ContentFixtures::tree('Live'), 2);
        $this->draft(EntityType::Block, (int) $published->getId(), ContentFixtures::tree('Draft'));
        $this->draft(EntityType::Block, (int) $draftOnly->getId(), ContentFixtures::tree('Draft'));

        $answer = $this->query(sprintf(
            '{ cmsBlocks(identifiers: ["%s", "%s", "%s"]) { items { identifier block_id %s } } }',
            $published->getIdentifier(),
            $draftOnly->getIdentifier(),
            $plain->getIdentifier(),
            self::TREE_FIELDS
        ));

        $this->assertArrayNotHasKey('errors', $answer);
        $items = array_column($answer['data']['cmsBlocks']['items'], null, 'identifier');
        $live = $items[$published->getIdentifier()];
        $this->assertSame((int) $published->getId(), $live['block_id']);
        $this->assertSame(ContentFixtures::tree('Live'), $live['blocks_json']);
        $this->assertSame(2, $live['blocks_version']);
        $this->assertSame(1, $live['blocks_revision']);
        foreach ([$draftOnly, $plain] as $block) {
            $item = $items[$block->getIdentifier()];
            $this->assertSame((int) $block->getId(), $item['block_id']);
            $this->assertNull($item['blocks_json'], 'A block with no publish has no tree.');
            $this->assertNull($item['blocks_version']);
            $this->assertNull($item['blocks_revision']);
            $this->assertNull($item['updated_at']);
        }
    }

    public function testAPageAndABlockWithTheSameIdKeepTheirOwnTrees(): void
    {
        // Entity IDs of pages and blocks overlap; the documents are told apart by their type. A block document with
        // the page's ID is written directly, since there may be no block with that ID.
        $page = $this->page();
        $block = $this->block();
        while ((int) $block->getId() === (int) $page->getId()) {
            $block = $this->block();
        }
        $this->publish(EntityType::Page, (int) $page->getId(), ContentFixtures::tree('Page'));
        $this->publish(EntityType::Block, (int) $block->getId(), ContentFixtures::tree('Block'));
        $resource = $this->om->get(ResourceConnection::class);
        $resource->getConnection()->insertOnDuplicate($resource->getTableName(DocumentService::DOCUMENTS), [
            'entity_type' => EntityType::Block->value,
            'entity_id' => (int) $page->getId(),
            'published_json' => ContentFixtures::tree('Not this block'),
            'published_schema_version' => 1,
            'published_at' => gmdate('Y-m-d H:i:s'),
        ], ['published_json']);
        $this->publish(EntityType::Page, (int) $page->getId(), ContentFixtures::tree('Page again'));

        $answer = $this->query(sprintf(
            '{ cmsPage(identifier: "%s") { blocks_json } cmsBlocks(identifiers: ["%s"]) { items { blocks_json } } }',
            $page->getIdentifier(),
            $block->getIdentifier()
        ));

        $this->assertSame(ContentFixtures::tree('Page again'), $answer['data']['cmsPage']['blocks_json']);
        $this->assertSame(ContentFixtures::tree('Block'), $answer['data']['cmsBlocks']['items'][0]['blocks_json']);
    }

    public function testAProductAnswersItsContentBlocksPublishedTree(): void
    {
        $block = $this->block();
        $this->publish(EntityType::Block, (int) $block->getId(), ContentFixtures::tree('Product story'));
        $this->draft(EntityType::Block, (int) $block->getId(), ContentFixtures::tree('Draft'));
        $product = $this->product((int) $block->getId());

        $answer = $this->productRoute($product, 'content_block { identifier block_id ' . self::TREE_FIELDS . ' }');

        $this->assertArrayNotHasKey('errors', $answer);
        $contentBlock = $answer['data']['route']['content_block'];
        $this->assertSame($block->getIdentifier(), $contentBlock['identifier']);
        $this->assertSame((int) $block->getId(), $contentBlock['block_id']);
        $this->assertSame(ContentFixtures::tree('Product story'), $contentBlock['blocks_json']);
        $this->assertSame(1, $contentBlock['blocks_revision']);
    }

    public function testAProductWithoutAContentBlockOrWithAnInactiveOneAnswersNull(): void
    {
        $inactive = $this->block(['active' => false]);
        $this->publish(EntityType::Block, (int) $inactive->getId(), ContentFixtures::tree('Hidden'));

        foreach ([null, (int) $inactive->getId()] as $blockId) {
            $answer = $this->productRoute($this->product($blockId), 'content_block { identifier blocks_json }');
            $this->assertArrayNotHasKey('errors', $answer);
            $this->assertNull($answer['data']['route']['content_block']);
        }
    }

    public function testTheAttributeIsAStoreViewSelectOfCmsBlocksOutsideTheDynamicFields(): void
    {
        $attribute = $this->om->get(\Magento\Eav\Model\Config::class)
            ->getAttribute(Product::ENTITY, AddContentBlockAttribute::ATTRIBUTE_CODE);

        $this->assertTrue((bool) $attribute->getId());
        $this->assertSame('int', $attribute->getBackendType());
        $this->assertSame('select', $attribute->getFrontendInput());
        $this->assertSame(\Magento\Catalog\Model\Category\Attribute\Source\Page::class, $attribute->getSourceModel());
        $this->assertTrue($attribute->isScopeStore());
        // Any of these would make Magento add it to ProductInterface a second time, as a scalar.
        $this->assertSame('0', (string) $attribute->getIsUserDefined());
        foreach (['is_visible_on_front', 'is_filterable', 'is_filterable_in_search', 'is_comparable',
            'used_in_product_listing', 'used_for_sort_by'] as $flag) {
            $this->assertSame('0', (string) $attribute->getData($flag), $flag);
        }
    }

    // ---- Helpers ----------------------------------------------------------------------------------------------

    /**
     * The store view's own active block before one for All Store Views (`Plugin/StoreViewBlockFirst.php`), so a
     * store view's block can replace an All Store Views one (spec 04, section 4.6); a disabled one does not.
     *
     * @magentoDbIsolation disabled
     */
    public function testCmsBlocksPreferTheStoreViewsOwnBlock(): void
    {
        $identifier = 'shubo-it-slot-' . uniqid();
        $make = function (array $stores, bool $active) use ($identifier): Block {
            $block = $this->om->create(Block::class)->setData([
                'identifier' => $identifier, 'title' => $identifier, 'content' => '', 'is_active' => (int) $active, 'store_id' => $stores,
            ]);
            $block->save();
            return $block;
        };
        $all = $make([0], true);
        $own = $make([1], false);
        try {
            $query = sprintf('{ cmsBlocks(identifiers: ["%s"]) { items { block_id } } }', $identifier);
            $this->assertSame((int) $all->getId(), $this->query($query)['data']['cmsBlocks']['items'][0]['block_id']);
            $own->setIsActive(true)->setStoreId([1])->save();
            $this->assertSame((int) $own->getId(), $this->query($query)['data']['cmsBlocks']['items'][0]['block_id']);
        } finally {
            $own->delete();
            $all->delete();
        }
    }

    private function page(): Page
    {
        $created = $this->om->get(PageFixture::class)->apply([]);
        return $this->om->create(Page::class)->load($created->getId());
    }

    /**
     * @param array<string, mixed> $data
     */
    private function block(array $data = []): Block
    {
        $created = $this->om->get(BlockFixture::class)->apply($data);
        return $this->om->create(Block::class)->load($created->getId());
    }

    private function product(?int $contentBlock): Product
    {
        $custom = ['tax_class_id' => '2'];
        if ($contentBlock !== null) {
            $custom[AddContentBlockAttribute::ATTRIBUTE_CODE] = (string) $contentBlock;
        }
        $created = $this->om->get(ProductFixture::class)->apply(['custom_attributes' => $custom]);
        return $this->om->create(Product::class)->load($created->getId());
    }

    private function draft(EntityType $type, int $id, string $json, int $schemaVersion = 1): void
    {
        $lock = $this->service->get($type, $id, $this->admin)->getLockVersion();
        $this->service->saveDraft($type, $id, $json, $schemaVersion, $lock, $this->admin);
    }

    private function publish(EntityType $type, int $id, string $json, int $schemaVersion = 1): void
    {
        $this->draft($type, $id, $json, $schemaVersion);
        $lock = $this->service->get($type, $id, $this->admin)->getLockVersion();
        $this->service->publish($type, $id, $lock, $this->admin);
    }

    /**
     * @return array<string, mixed>
     */
    private function productRoute(Product $product, string $fields): array
    {
        $suffix = (string) $this->om->get(ScopeConfigInterface::class)
            ->getValue('catalog/seo/product_url_suffix', ScopeInterface::SCOPE_STORE, 'default');
        return $this->query(sprintf(
            '{ route(url: "%s%s") { type ... on ProductInterface { sku %s } } }',
            $product->getUrlKey(),
            $suffix,
            $fields
        ));
    }

    /**
     * @return array{data?: array<string, mixed>, errors?: list<array<string, mixed>>}
     */
    private function query(string $query): array
    {
        // What a new request starts with: Magento builds the schema from the fields the query names.
        $this->om->get(TypeRegistry::class)->_resetState();
        $request = $this->om->create(Http::class);
        $request->setPathInfo('/graphql');
        $request->setMethod('POST');
        $request->setContent(json_encode(['query' => $query], JSON_THROW_ON_ERROR));
        $request->setHeaders($this->om->create(Headers::class)->addHeaders(['Content-Type' => 'application/json']));
        $response = $this->om->create(GraphQl::class)->dispatch($request);
        $output = json_decode((string) $response->getContent(), true, flags: JSON_THROW_ON_ERROR);
        $this->assertArrayNotHasKey('errors', $output, json_encode($output['errors'] ?? null));
        return $output;
    }
}
