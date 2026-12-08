<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\Backend\Model\Menu\Config as MenuConfig;
use Magento\Catalog\Test\Fixture\Category as CategoryFixture;
use Magento\Catalog\Test\Fixture\Product as ProductFixture;
use Magento\Framework\App\RequestInterface;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\ObjectManagerInterface;
use Magento\Framework\View\Element\UiComponent\DataProvider\CollectionFactory;
use Magento\Framework\View\Element\UiComponentFactory;
use Magento\Framework\View\Element\UiComponentInterface;
use Magento\TestFramework\Helper\Bootstrap;
use Magento\User\Model\User;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Model\ContentStatus;
use Shubo\Content\Model\DocumentService;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Test\Integration\Support\ContentFixtures;

/**
 * The Pages and Blocks lists, visual first (spec 04, section 3.6, check 17): each row's content status, last
 * published and last edited; the status filter; the statuses read in the same query as the page of rows; a block's
 * "Used on"; the row actions; the removed columns; and the "Storefront content" menu.
 *
 * @magentoAppArea adminhtml
 * @magentoDbIsolation enabled
 */
class AdminListsTest extends TestCase
{
    private ObjectManagerInterface $om;
    private ContentFixtures $fixtures;
    private DocumentService $documents;

    protected function setUp(): void
    {
        $this->om = Bootstrap::getObjectManager();
        $this->fixtures = new ContentFixtures();
        $this->documents = $this->om->get(DocumentService::class);
    }

    public function testThePagesListShowsEachContentStatusWithItsLastPublishAndEdit(): void
    {
        [$ids, $publisher, $editor] = $this->pagesInEveryStatus();
        $items = $this->rows('cms_page_listing', 'page_id', $ids);

        $this->assertSame(ContentStatus::HTML, $items[$ids['html']]['content_status']);
        $this->assertSame(ContentStatus::NEVER_PUBLISHED, $items[$ids['empty']]['content_status']);
        $this->assertSame(ContentStatus::NEVER_PUBLISHED, $items[$ids['draft']]['content_status']);
        $this->assertSame(ContentStatus::PUBLISHED, $items[$ids['published']]['content_status']);
        $this->assertSame(ContentStatus::UNPUBLISHED_CHANGES, $items[$ids['changed']]['content_status']);

        $publisherName = $publisher->getUserName();
        $editorName = $editor->getUserName();
        $this->assertStringEndsWith(' · ' . $publisherName, $items[$ids['published']]['last_published_at']);
        $this->assertSame('', $items[$ids['published']]['last_edited_at'], 'No draft, no last edit.');
        $this->assertStringEndsWith(' · ' . $publisherName, $items[$ids['changed']]['last_published_at']);
        $this->assertStringEndsWith(' · ' . $editorName, $items[$ids['changed']]['last_edited_at']);
        $this->assertStringEndsWith(' · ' . $editorName, $items[$ids['draft']]['last_edited_at']);
        $this->assertSame('', $items[$ids['draft']]['last_published_at']);
        $this->assertSame('', $items[$ids['html']]['last_published_at']);

        // The author's name is a snapshot: it survives the admin.
        $publisher->delete();
        $items = $this->rows('cms_page_listing', 'page_id', $ids);
        $this->assertStringEndsWith(' · ' . $publisherName, $items[$ids['published']]['last_published_at']);
    }

    public function testFilteringByAStatusShowsOnlyThoseRows(): void
    {
        [$ids] = $this->pagesInEveryStatus();
        foreach ([
            ContentStatus::HTML => ['html'],
            ContentStatus::NEVER_PUBLISHED => ['empty', 'draft'],
            ContentStatus::PUBLISHED => ['published'],
            ContentStatus::UNPUBLISHED_CHANGES => ['changed'],
        ] as $status => $names) {
            $items = $this->rows('cms_page_listing', 'page_id', $ids, ['content_status' => $status]);
            $expected = array_map(static fn (string $name): int => $ids[$name], $names);
            sort($expected);
            $this->assertSame($expected, array_keys($items), $status);
        }
    }

    public function testHtmlIsLabelledNotShown(): void
    {
        $this->assertSame('HTML – not shown', ContentStatus::labels()[ContentStatus::HTML]);
    }

    public function testTheListAndTheFormAgreeOnWhatIsHtml(): void
    {
        $status = $this->om->get(ContentStatus::class);
        $ids = [];
        foreach (['nbsp' => "\u{00A0}\u{00A0}", 'ascii' => " \t\n\r\f\v ", 'text' => "\n<p>x</p>"] as $name => $content) {
            $ids[$name] = (int) $this->fixtures->page(['content' => $content])->getId();
            $expected = $name === 'ascii' ? ContentStatus::NEVER_PUBLISHED : ContentStatus::HTML;
            $this->assertSame($expected, $status->forEntity(EntityType::Page, $ids[$name], $content), $name);
        }
        $items = $this->rows('cms_page_listing', 'page_id', $ids);
        $this->assertSame(ContentStatus::HTML, $items[$ids['nbsp']]['content_status'], 'A no-break space is content, in SQL as in PHP.');
        $this->assertSame(ContentStatus::NEVER_PUBLISHED, $items[$ids['ascii']]['content_status']);
        $this->assertSame(ContentStatus::HTML, $items[$ids['text']]['content_status']);
    }

    public function testTheStatusesAreReadInTheSameQueryAsThePageOfRows(): void
    {
        [$ids] = $this->pagesInEveryStatus();
        $db = $this->om->get(ResourceConnection::class)->getConnection();
        $profiler = $db->getProfiler();
        $counts = [];
        foreach ([2, 5] as $rows) {
            $collection = $this->om->create(CollectionFactory::class)->getReport('cms_page_listing_data_source');
            $collection->addFieldToFilter('main_table.page_id', ['in' => array_slice(array_values($ids), 0, $rows)]);
            $profiler->setEnabled(true);
            $profiler->clear();
            $loaded = $collection->load();
            $counts[$rows] = $profiler->getTotalNumQueries();
            $profiler->setEnabled(false);
            $this->assertCount($rows, $loaded);
            foreach ($loaded as $page) {
                $this->assertNotNull($page->getData('content_status'));
            }
        }
        $this->assertSame($counts[2], $counts[5], 'More rows, no more queries.');
        $this->assertStringContainsString('shubo_doc', (string) $collection->getSelect());
    }

    public function testABlockShowsWhereItIsUsed(): void
    {
        $block = (int) $this->fixtures->block()->getId();
        $unused = (int) $this->fixtures->block()->getId();
        $category = $this->om->get(CategoryFixture::class)->apply(['name' => 'Linen shirts', 'landing_page' => $block]);
        $this->om->get(ProductFixture::class)->apply(['name' => 'Blue linen shirt', 'content_block' => $block]);
        $this->om->get(ProductFixture::class)->apply(['name' => 'Apron', 'content_block' => $block]);

        $items = $this->rows('cms_block_listing', 'block_id', [$block, $unused]);

        $this->assertSame('1 category: Linen shirts · 2 products: Apron, Blue linen shirt', $items[$block]['used_on']);
        $this->assertSame('', $items[$unused]['used_on']);
        $this->assertNotNull($category->getId());
    }

    public function testTheRowActionsInOrder(): void
    {
        [$ids] = $this->pagesInEveryStatus();
        $auth = $this->om->get(\Magento\Backend\Model\Auth::class);
        $auth->login(\Magento\TestFramework\Bootstrap::ADMIN_NAME, \Magento\TestFramework\Bootstrap::ADMIN_PASSWORD);
        // Magento builds its in-memory ACL for the first role asked about (spec 04, section 3.4).
        $this->fixtures->resetAcl();
        try {
            $items = $this->rows('cms_page_listing', 'page_id', $ids);
        } finally {
            $auth->getAuthStorage()->destroy(['send_expire_cookie' => false]);
        }

        $html = $items[$ids['html']]['actions'];
        $this->assertSame(['edit_visually_1', 'settings', 'view_1', 'convert', 'delete'], array_keys($html));
        $this->assertSame('Edit visually', (string) $html['edit_visually_1']['label']);
        $this->assertStringContainsString('shubo_content/editor/launch/type/cms-page/id/' . $ids['html'] . '/store/1/', $html['edit_visually_1']['href']);
        $this->assertSame('_blank', $html['edit_visually_1']['target']);
        $this->assertStringContainsString('cms/page/edit/page_id/' . $ids['html'], $html['settings']['href']);
        $this->assertStringContainsString('shubo_content/convert/index/type/cms-page/id/' . $ids['html'], $html['convert']['href']);
        $this->assertTrue($html['convert']['post']);
        $this->assertTrue($html['delete']['post']);

        $this->assertArrayNotHasKey('convert', $items[$ids['published']]['actions'], 'Convert only on HTML.');
        $this->assertArrayNotHasKey('convert', $items[$ids['empty']]['actions']);
    }

    public function testColumnsTheStorefrontDoesNotReadAreGone(): void
    {
        $pages = $this->columns('cms_page_listing', 'cms_page_columns');
        foreach (['page_layout', 'custom_theme_from', 'custom_theme_to', 'custom_theme', 'custom_root_template', 'meta_keywords'] as $removed) {
            $this->assertNotContains($removed, $pages);
        }
        foreach (['title', 'identifier', 'content_status', 'last_published_at', 'last_edited_at', 'is_active', 'actions'] as $kept) {
            $this->assertContains($kept, $pages);
        }
        $this->assertContains('used_on', $this->columns('cms_block_listing', 'cms_block_columns'));
    }

    public function testPagesAndBlocksAreUnderStorefrontContent(): void
    {
        $menu = $this->om->get(MenuConfig::class)->getMenu();
        foreach (['Magento_Cms::cms_page', 'Magento_Cms::cms_block'] as $item) {
            $parents = array_map(static fn ($parent) => $parent->getId(), $menu->getParentItems($item));
            $this->assertSame(['Magento_Backend::content', 'Shubo_Content::storefront_content'], $parents, $item);
        }
    }

    /**
     * A page in each status: HTML, empty, a draft never published, published, and published with a draft.
     *
     * @return array{0: array<string, int>, 1: User, 2: User} the IDs by name, the publisher, the editor
     */
    private function pagesInEveryStatus(): array
    {
        $publisher = $this->fixtures->admin(ContentFixtures::ALL);
        $editor = $this->fixtures->admin(ContentFixtures::ALL);
        $ids = [
            'html' => (int) $this->fixtures->page(['content' => '<p>Old HTML</p>'])->getId(),
            'empty' => (int) $this->fixtures->page(['content' => ''])->getId(),
            'draft' => (int) $this->fixtures->page(['content' => ''])->getId(),
            'published' => (int) $this->fixtures->page(['content' => ''])->getId(),
            'changed' => (int) $this->fixtures->page(['content' => '<p>Old HTML</p>'])->getId(),
        ];
        $this->documents->saveDraft(EntityType::Page, $ids['draft'], ContentFixtures::tree('A'), 1, 0, $editor);
        foreach (['published', 'changed'] as $name) {
            $lock = $this->documents->saveDraft(EntityType::Page, $ids[$name], ContentFixtures::tree('A'), 1, 0, $publisher)->getLockVersion();
            $this->documents->publish(EntityType::Page, $ids[$name], $lock, $publisher);
        }
        $lock = $this->documents->get(EntityType::Page, $ids['changed'], $editor)->getLockVersion();
        $this->documents->saveDraft(EntityType::Page, $ids['changed'], ContentFixtures::tree('B'), 1, $lock, $editor);
        return [$ids, $publisher, $editor];
    }

    /**
     * The list's rows for these IDs as the admin's list gets them (filters applied, columns prepared).
     *
     * @param int[] $ids
     * @param array<string, string> $filters
     * @return array<int, array<string, mixed>> by ID, in ID order
     */
    private function rows(string $namespace, string $idField, array $ids, array $filters = []): array
    {
        $request = $this->om->get(RequestInterface::class);
        $request->setParams([
            'namespace' => $namespace,
            'filters' => [$idField => ['from' => min($ids), 'to' => max($ids)], ...$filters],
            'paging' => ['pageSize' => 200, 'current' => 1],
        ]);
        $component = $this->om->create(UiComponentFactory::class)->create($namespace);
        $this->prepare($component);
        $data = $component->getContext()->getDataSourceData($component);
        $items = [];
        foreach ($data[$namespace . '_data_source']['config']['data']['items'] as $item) {
            if (in_array((int) $item[$idField], array_map('intval', array_values($ids)), true)) {
                $items[(int) $item[$idField]] = $item;
            }
        }
        ksort($items);
        return $items;
    }

    /** @return string[] the names of the list's columns */
    private function columns(string $namespace, string $columns): array
    {
        $this->om->get(RequestInterface::class)->setParams(['namespace' => $namespace]);
        $component = $this->om->create(UiComponentFactory::class)->create($namespace);
        return array_keys($component->getComponent($columns)->getChildComponents());
    }

    private function prepare(UiComponentInterface $component): void
    {
        foreach ($component->getChildComponents() as $child) {
            $this->prepare($child);
        }
        $component->prepare();
    }
}
