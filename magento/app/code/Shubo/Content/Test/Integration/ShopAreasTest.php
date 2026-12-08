<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\Cms\Model\Block;
use Magento\Cms\Model\ResourceModel\Block as BlockResource;
use Magento\Framework\App\Request\Http as HttpRequest;
use Magento\Framework\Data\Form\FormKey;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Message\MessageInterface;
use Magento\Store\Model\StoreManagerInterface;
use Magento\Store\Test\Fixture\Store as StoreFixture;
use Magento\TestFramework\TestCase\AbstractBackendController;
use Shubo\Content\Model\Admin\EntryLink;
use Shubo\Content\Model\ContentStatus;
use Shubo\Content\Model\ShopAreas;

/**
 * Shop areas and the slot blocks' protection (spec 04, section 3.6, check 20): which block serves each store view,
 * with disabled and store-view blocks; Create; Enable; the page; a slot block's identifier kept; the last block of a
 * store view not deleted, singly or by mass action, nor moved to other store views; a store-view block beside an All Store Views one deleted.
 *
 * The test database may hold slot blocks of its own (an earlier test's, `Shubo_DemoContent`'s); each test starts by
 * moving them out of the way inside its transaction.
 *
 * @magentoAppArea adminhtml
 * @magentoDbIsolation enabled
 */
class ShopAreasTest extends AbstractBackendController
{
    private const FOOTER = 'storefront-footer';

    protected $resource = 'Magento_Cms::block';
    protected $uri = 'backend/shubo_content/shopareas/index';

    private ShopAreas $areas;

    /** @var array<int, string> slot blocks moved out of the way: ID => identifier */
    private array $moved = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->areas = $this->_objectManager->get(ShopAreas::class);
        $db = $this->_objectManager->get(\Magento\Framework\App\ResourceConnection::class)->getConnection();
        $table = $db->getTableName('cms_block');
        $this->moved = $db->fetchPairs(
            $db->select()->from($table, ['block_id', 'identifier'])->where('identifier IN (?)', array_keys(ShopAreas::SLOTS))
        );
        foreach (array_keys($this->moved) as $id) {
            $db->update($table, ['identifier' => 'moved-' . $id], ['block_id = ?' => $id]);
        }
    }

    protected function tearDown(): void
    {
        // Put them back, also where the test ran without a transaction.
        $db = $this->_objectManager->get(\Magento\Framework\App\ResourceConnection::class)->getConnection();
        foreach ($this->moved as $id => $identifier) {
            $db->update($db->getTableName('cms_block'), ['identifier' => $identifier], ['block_id = ?' => $id]);
        }
        parent::tearDown();
    }

    public function testEachStoreViewHasTheFiveAreasAndCreateMakesAMissingOne(): void
    {
        $areas = $this->areas->all();
        $this->assertSame(array_keys(ShopAreas::SLOTS), array_keys($areas[1]));
        foreach ($areas[1] as $area) {
            $this->assertSame(['blocks' => [], 'served' => null], $area);
        }

        $id = $this->areas->create(self::FOOTER, 1);
        $area = $this->areas->all()[1][self::FOOTER];
        $this->assertSame($id, $area['served']);
        $this->assertSame([0], $area['blocks'][0]['stores'], 'The first block of an area is for All Store Views.');
        $this->assertSame(ContentStatus::NEVER_PUBLISHED, $area['blocks'][0]['status']);

        $this->expectException(LocalizedException::class);
        $this->areas->create(self::FOOTER, 1);
    }

    /**
     * @magentoDbIsolation disabled
     */
    public function testServingPerStoreViewWithDisabledAndStoreViewBlocks(): void
    {
        $second = $this->_objectManager->get(StoreFixture::class)->apply([]);
        $this->_objectManager->get(StoreManagerInterface::class)->reinitStores();
        $secondId = (int) $second->getId();
        $made = [];
        try {
            $all = $made[] = $this->block([0]);
            $own = $made[] = $this->block([$secondId], false);
            $areas = $this->areas->all();
            $this->assertSame($all, $areas[1][self::FOOTER]['served']);
            $this->assertSame($all, $areas[$secondId][self::FOOTER]['served'], 'A disabled store-view block does not serve.');
            $this->assertSame([$all, $own], array_column($areas[$secondId][self::FOOTER]['blocks'], 'id'));
            $this->assertFalse($areas[$secondId][self::FOOTER]['blocks'][1]['is_active']);

            // Create is refused while a block of the identifier is assigned, disabled included.
            try {
                $this->areas->create(self::FOOTER, $secondId);
                $this->fail('Create is offered only for a missing block.');
            } catch (LocalizedException) {
                $this->addToAssertionCount(1);
            }

            $this->setActive($own, true);
            $this->assertSame($own, $this->areas->served(self::FOOTER, $secondId), 'The store view\'s own block serves once enabled.');
            $this->assertSame($all, $this->areas->served(self::FOOTER, 1));

            // A store-view block beside an All Store Views one can be deleted; the fallback serves again.
            $this->assertNull($this->areas->deletionRefusal([$own]));
            // The All Store Views block is the last of store view 1.
            $this->assertStringContainsString('Default Store View', (string) $this->areas->deletionRefusal([$all]));
            // Both together would leave both store views without one.
            $this->assertNotNull($this->areas->deletionRefusal([$own, $all]));

            // Its store views: the All Store Views block cannot be narrowed to the second store view, which would
            // leave store view 1 without a footer (#364's review); a save that keeps them, or a move another block
            // covers, is not refused.
            $this->assertStringContainsString(
                'assigning it to other store views',
                (string) $this->areas->refusal($all, self::FOOTER, false, [$secondId])
            );
            $this->assertNull($this->areas->refusal($all, self::FOOTER, false, [0]));
            $this->assertNull($this->areas->refusal($own, self::FOOTER, false, [1]), 'Store view 2 keeps the All Store Views block.');
            $block = $this->load($all);
            $block->setData('store_id', [$secondId]);
            try {
                $this->_objectManager->get(BlockResource::class)->save($block);
                $this->fail('The last block of store view 1 is not moved to another store view.');
            } catch (LocalizedException $e) {
                $this->assertStringContainsString('Default Store View', $e->getMessage());
            }
            $this->assertSame([0], array_map('intval', (array) $this->load($all)->getData('store_id')));
        } finally {
            foreach ($made as $id) {
                $this->_objectManager->get(\Magento\Framework\App\ResourceConnection::class)->getConnection()
                    ->delete('cms_block', ['block_id = ?' => $id]);
            }
            $this->_objectManager->get(StoreFixture::class)->revert($second);
            $this->_objectManager->get(StoreManagerInterface::class)->reinitStores();
        }
    }

    /**
     * Outside a test transaction: a save or delete refused inside Magento's own transaction rolls it back.
     *
     * @magentoDbIsolation disabled
     */
    public function testASlotBlockKeepsItsIdentifierAndTheLastOneIsNotDeleted(): void
    {
        $id = $this->block([0]);
        try {
            $block = $this->load($id);
            $block->setIdentifier('storefront-footer-old');
            try {
                $this->_objectManager->get(BlockResource::class)->save($block);
                $this->fail('A slot block\'s identifier cannot change.');
            } catch (LocalizedException $e) {
                $this->assertStringContainsString('cannot change', $e->getMessage());
            }
            $block = $this->load($id);
            $this->assertSame(self::FOOTER, $block->getIdentifier());
            $block->setTitle('A new title');
            $this->_objectManager->get(BlockResource::class)->save($block);
            $this->assertSame('A new title', $this->load($id)->getTitle(), 'Other fields still save.');

            try {
                $this->_objectManager->get(BlockResource::class)->delete($this->load($id));
                $this->fail('The last block of an area is not deleted.');
            } catch (LocalizedException $e) {
                $this->assertStringContainsString('last footer columns', $e->getMessage());
            }
            $this->assertSame($id, (int) $this->load($id)->getId());
        } finally {
            $this->_objectManager->get(\Magento\Framework\App\ResourceConnection::class)->getConnection()
                ->delete('cms_block', ['block_id = ?' => $id]);
        }
    }

    public function testTheMassDeleteRefusesWithoutDeletingAnything(): void
    {
        $slot = $this->block([0]);
        $other = (int) $this->_objectManager->get(\Magento\Cms\Test\Fixture\Block::class)->apply([])->getId();
        $this->getRequest()->setMethod(HttpRequest::METHOD_POST)->setPostValue([
            'form_key' => $this->_objectManager->get(FormKey::class)->getFormKey(),
            'namespace' => 'cms_block_listing',
            'selected' => [$other, $slot],
        ]);
        $this->dispatch('backend/cms/block/massDelete');

        $this->assertSame($slot, (int) $this->load($slot)->getId());
        $this->assertSame($other, (int) $this->load($other)->getId(), 'Nothing is deleted.');
        $this->assertSessionMessages(
            $this->callback(static fn (array $messages): bool => count($messages) === 1 && str_starts_with($messages[0], 'Nothing was deleted.')),
            MessageInterface::TYPE_ERROR
        );
    }

    /**
     * @magentoConfigFixture default_store web/secure/base_link_url https://shop.example/
     */
    public function testThePageListsTheAreasWithTheirActions(): void
    {
        $served = $this->block([0]);
        $this->dispatch($this->uri);
        $html = $this->getResponse()->getBody();
        foreach (ShopAreas::SLOTS as $identifier => $purpose) {
            $this->assertStringContainsString('data-slot="' . $identifier . '"', $html);
            $this->assertStringContainsString($purpose, $html);
        }
        $this->assertMatchesRegularExpression('#data-block="' . $served . '" data-serves=""#', $html);
        $this->assertStringContainsString('shubo_content/editor/launch/type/cms-block/id/' . $served . '/store/1/', $html);
        $this->assertStringContainsString('href="https://shop.example/"', $html, 'The footer\'s preview is the home page.');
        $this->assertSame(4, substr_count($html, 'name="identifier"'), 'Create for the four areas without a block.');
        $this->assertSame(
            'https://shop.example/contact',
            $this->_objectManager->get(\Shubo\Content\Model\ShopAreaPreview::class)->url('storefront-contact', 1),
            'The contact details\' preview is the contact page.'
        );
    }

    /**
     * "View on shop" in the Blocks list is only on the block that serves the store view (#364's review): not on a
     * disabled one, nor on an All Store Views one that a store view's own block outranks there.
     *
     * @magentoDbIsolation disabled
     */
    public function testViewOnShopIsOnlyOnTheBlockThatServes(): void
    {
        $second = $this->_objectManager->get(StoreFixture::class)->apply([]);
        $this->_objectManager->get(StoreManagerInterface::class)->reinitStores();
        $secondId = (int) $second->getId();
        $config = $this->_objectManager->get(\Magento\Framework\App\Config\MutableScopeConfigInterface::class);
        $config->setValue(EntryLink::STOREFRONT_URL_PATH, 'https://shop.example/', 'store', 'default');
        $config->setValue(EntryLink::STOREFRONT_URL_PATH, 'https://second.example/', 'store', $second->getCode());
        $made = [];
        try {
            $all = $made[] = $this->block([0]);
            $own = $made[] = $this->block([$secondId]);
            $items = $this->blockRows([$all, $own]);
            $this->assertSame('https://shop.example/', $items[$all]['actions']['view_1']['href'] ?? null);
            $this->assertArrayNotHasKey('view_' . $secondId, $items[$all]['actions'], 'Outranked in the second store view.');
            $this->assertSame('https://second.example/', $items[$own]['actions']['view_' . $secondId]['href'] ?? null);

            $this->setActive($own, false);
            $items = $this->blockRows([$all, $own]);
            $this->assertArrayNotHasKey('view_' . $secondId, $items[$own]['actions'], 'A disabled block does not serve.');
            $this->assertArrayHasKey('settings', $items[$own]['actions']);
            $this->assertSame('https://second.example/', $items[$all]['actions']['view_' . $secondId]['href'] ?? null);
        } finally {
            $config->setValue(EntryLink::STOREFRONT_URL_PATH, null, 'store', 'default');
            $config->setValue(EntryLink::STOREFRONT_URL_PATH, null, 'store', $second->getCode());
            foreach ($made as $id) {
                $this->_objectManager->get(\Magento\Framework\App\ResourceConnection::class)->getConnection()
                    ->delete('cms_block', ['block_id = ?' => $id]);
            }
            $this->_objectManager->get(StoreFixture::class)->revert($second);
            $this->_objectManager->get(StoreManagerInterface::class)->reinitStores();
        }
    }

    public function testCreateThroughTheAdmin(): void
    {
        $formKey = $this->_objectManager->get(FormKey::class)->getFormKey();
        $this->getRequest()->setMethod(HttpRequest::METHOD_POST)->setPostValue(['form_key' => $formKey, 'identifier' => self::FOOTER, 'store' => 1]);
        $this->dispatch('backend/shubo_content/shopareas/create');
        $this->assertRedirect($this->stringContains('shubo_content/shopareas/index'));
        $this->assertNotNull($this->areas->served(self::FOOTER, 1));
    }

    public function testEnableThroughTheAdmin(): void
    {
        $disabled = $this->block([0], false);
        $this->assertNull($this->areas->served(self::FOOTER, 1));
        $this->getRequest()->setMethod(HttpRequest::METHOD_POST)->setPostValue([
            'form_key' => $this->_objectManager->get(FormKey::class)->getFormKey(),
            'block' => $disabled,
        ]);
        $this->dispatch('backend/shubo_content/shopareas/enable');
        $this->assertSessionMessages($this->logicalNot($this->isEmpty()), MessageInterface::TYPE_SUCCESS);
        $this->assertSame($disabled, $this->areas->served(self::FOOTER, 1));
    }

    /** A footer block for these store views. */
    private function block(array $stores, bool $active = true): int
    {
        $block = $this->_objectManager->create(Block::class)->setData([
            'identifier' => self::FOOTER,
            'title' => 'Footer ' . uniqid(),
            'is_active' => (int) $active,
            'content' => '',
            'store_id' => $stores,
        ]);
        $this->_objectManager->get(BlockResource::class)->save($block);
        return (int) $block->getId();
    }

    /**
     * The Blocks list's rows of these blocks, as its data source answers them.
     *
     * @param int[] $ids
     * @return array<int, array<string, mixed>>
     */
    private function blockRows(array $ids): array
    {
        $namespace = 'cms_block_listing';
        $this->_objectManager->get(\Magento\Framework\App\RequestInterface::class)->setParams([
            'namespace' => $namespace,
            'filters' => ['block_id' => ['from' => min($ids), 'to' => max($ids)]],
            'paging' => ['pageSize' => 200, 'current' => 1],
        ]);
        $component = $this->_objectManager->create(\Magento\Framework\View\Element\UiComponentFactory::class)->create($namespace);
        $prepare = static function (\Magento\Framework\View\Element\UiComponentInterface $component) use (&$prepare): void {
            foreach ($component->getChildComponents() as $child) {
                $prepare($child);
            }
            $component->prepare();
        };
        $prepare($component);
        $items = [];
        foreach ($component->getContext()->getDataSourceData($component)[$namespace . '_data_source']['config']['data']['items'] as $item) {
            $items[(int) $item['block_id']] = $item;
        }
        return $items;
    }

    private function load(int $id): Block
    {
        $block = $this->_objectManager->create(Block::class);
        $this->_objectManager->get(BlockResource::class)->load($block, $id);
        return $block;
    }

    private function setActive(int $id, bool $active): void
    {
        $db = $this->_objectManager->get(\Magento\Framework\App\ResourceConnection::class)->getConnection();
        $db->update($db->getTableName('cms_block'), ['is_active' => (int) $active], ['block_id = ?' => $id]);
    }
}
