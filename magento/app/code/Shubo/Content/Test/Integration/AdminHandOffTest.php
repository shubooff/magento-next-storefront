<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\Cms\Model\Block\DataProvider as BlockDataProvider;
use Magento\Cms\Model\Page\DataProvider as PageDataProvider;
use Magento\Framework\App\RequestInterface;
use Magento\Framework\AuthorizationInterface;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\ObjectManagerInterface;
use Magento\Store\Model\StoreManagerInterface;
use Magento\Ui\Component\Control\SplitButton;
use Magento\Store\Test\Fixture\Store as StoreFixture;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Block\Adminhtml\EditVisuallyBlockButton;
use Shubo\Content\Block\Adminhtml\EditVisuallyPageButton;
use Shubo\Content\Block\Adminhtml\SaveAndEditVisuallyBlockButton;
use Shubo\Content\Block\Adminhtml\SaveAndEditVisuallyPageButton;
use Shubo\Content\Model\Admin\EntryLink;
use Shubo\Content\Model\Auth\EditorSessions;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Plugin\Adminhtml\SaveAndEditVisually;
use Shubo\Content\Plugin\Adminhtml\VisualContentField;
use Shubo\Content\Test\Integration\Support\ContentFixtures;

/**
 * The admin side of the hand-off (spec 04, section 3.5 and section 5, step 1): the "Edit visually" button, the
 * entry link and the hidden content field; and the settings form of section 3.6 (D-114): the hidden design fields and
 * "Save and edit visually".
 *
 * @magentoAppArea adminhtml
 * @magentoDbIsolation enabled
 */
class AdminHandOffTest extends TestCase
{
    private ObjectManagerInterface $om;
    private ContentFixtures $fixtures;

    protected function setUp(): void
    {
        $this->om = Bootstrap::getObjectManager();
        $this->fixtures = new ContentFixtures();
    }

    public function testTheButtonIsOnASavedPage(): void
    {
        $id = (int) $this->fixtures->page()->getId();
        $data = $this->button(EditVisuallyPageButton::class, ['page_id' => $id])->getButtonData();

        $this->assertSame('Edit visually', (string) $data['label']);
        $this->assertStringContainsString(
            'shubo_content/editor/launch/type/cms-page/id/' . $id . '/store/1/',
            self::js($data['on_click'])
        );
        $this->assertStringContainsString("'_blank', 'noopener'", $data['on_click']);
        $this->assertArrayNotHasKey('options', $data, 'One store view: a plain button.');
    }

    public function testTheButtonIsOnASavedBlock(): void
    {
        $id = (int) $this->fixtures->block()->getId();
        $data = $this->button(EditVisuallyBlockButton::class, ['block_id' => $id])->getButtonData();

        $this->assertSame('Edit visually', (string) $data['label']);
        $this->assertStringContainsString(
            'shubo_content/editor/launch/type/cms-block/id/' . $id . '/',
            self::js($data['on_click'])
        );
    }

    public function testNoButtonBeforeTheFirstSaveOrWithoutThePermission(): void
    {
        $this->assertSame([], $this->button(EditVisuallyPageButton::class, [])->getButtonData());
        $this->assertSame([], $this->button(EditVisuallyBlockButton::class, [])->getButtonData());
        $id = (int) $this->fixtures->page()->getId();
        $this->assertSame([], $this->button(EditVisuallyPageButton::class, ['page_id' => $id], false)->getButtonData());
    }

    /**
     * "All Store Views" is each store view.
     *
     * @magentoDbIsolation disabled
     */
    public function testContentInSeveralStoreViewsGetsADropdown(): void
    {
        $store = $this->om->get(StoreFixture::class)->apply([]);
        $this->om->get(StoreManagerInterface::class)->reinitStores();
        try {
            $page = $this->fixtures->page();
            $page->setStoreId([0])->setStores([0])->save();
            $id = (int) $page->getId();
            $data = $this->button(EditVisuallyPageButton::class, ['page_id' => $id])->getButtonData();

            $this->assertCount(2, $data['options']);
            $this->assertArrayNotHasKey('on_click', $data, 'A split button\'s main button takes no handler.');
            $html = $this->om->create(SplitButton::class, ['data' => $data])->toHtml();
            $this->assertMatchesRegularExpression(
                '#<button[^>]*class="action-default primary"[^>]*data-toggle="dropdown"#',
                $html,
                'The main button opens the list of store views.'
            );
            foreach ([1, (int) $store->getId()] as $storeId) {
                $this->assertMatchesRegularExpression(
                    '#<span id="([^"]*shubo_edit_visually_store_' . $storeId . ')"#',
                    $html
                );
                preg_match('#<span id="([^"]*shubo_edit_visually_store_' . $storeId . ')"#', $html, $item);
                $this->assertStringContainsString('#' . $item[1], $html, 'The item\'s click handler is bound to it.');
            }
            $this->assertStringContainsString('/store/1/', self::js($data['options'][0]['onclick']));
            $this->assertStringContainsString('/store/' . $store->getId() . '/', self::js($data['options'][1]['onclick']));
            $this->om->get(\Magento\Cms\Api\PageRepositoryInterface::class)->deleteById($id);
        } finally {
            $this->om->get(StoreFixture::class)->revert($store);
            $this->om->get(StoreManagerInterface::class)->reinitStores();
        }
    }

    /**
     * @magentoDbIsolation disabled
     */
    public function testADisabledStoreViewIsNotOffered(): void
    {
        $store = $this->om->get(StoreFixture::class)->apply(['is_active' => 0]);
        $this->om->get(StoreManagerInterface::class)->reinitStores();
        $page = $this->fixtures->page();
        try {
            $page->setStoreId([0])->setStores([0])->save();
            $this->assertSame([1], array_keys($this->om->get(EntryLink::class)->storeViews(EntityType::Page, (int) $page->getId())));
        } finally {
            $page->delete();
            $this->om->get(StoreFixture::class)->revert($store);
            $this->om->get(StoreManagerInterface::class)->reinitStores();
        }
    }

    /**
     * @magentoConfigFixture default_store web/secure/base_link_url https://shop.example/
     */
    public function testTheEntryLinkCarriesAFreshCodeToTheStorefront(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $id = (int) $this->fixtures->page()->getId();

        $url = $this->om->get(EntryLink::class)->create($admin, EntityType::Page, $id);

        $this->assertMatchesRegularExpression('#^https://shop\.example/editor/enter\?code=[0-9a-f]{64}$#', $url);
        $entry = $this->om->get(EditorSessions::class)->takeCode(substr($url, -64));
        $this->assertSame((int) $admin->getId(), $entry['admin_user_id']);
        $this->assertSame(EntityType::Page, $entry['entity_type']);
        $this->assertSame($id, $entry['entity_id']);
        $this->assertSame(1, $entry['store_id']);
    }

    /**
     * @magentoConfigFixture default_store web/secure/base_link_url https://shop.example/
     */
    public function testTheEntryLinkRefusesAStoreViewThatDoesNotShowTheContent(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $id = (int) $this->fixtures->page()->getId();

        $this->expectException(LocalizedException::class);
        $this->om->get(EntryLink::class)->create($admin, EntityType::Page, $id, 99);
    }

    /**
     * @magentoConfigFixture default_store web/secure/base_link_url {{unsecure_base_link_url}}
     */
    public function testTheEntryLinkNeedsAStorefrontUrl(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $id = (int) $this->fixtures->page()->getId();

        $this->expectException(LocalizedException::class);
        $this->om->get(EntryLink::class)->create($admin, EntityType::Page, $id);
    }

    public function testTheContentFieldIsHiddenWithANoteForEachKindOfContent(): void
    {
        $html = (int) $this->fixtures->page()->getId();
        $empty = (int) $this->fixtures->page(['content' => ''])->getId();
        $block = (int) $this->fixtures->block()->getId();
        $meta = ['content' => ['children' => ['content' => []]], 'general' => ['children' => ['content' => []]]];
        $pageProvider = $this->createStub(PageDataProvider::class);
        $blockProvider = $this->createStub(BlockDataProvider::class);

        // HTML is not on the shop (D-114): its field is hidden too, with a note to convert it.
        foreach ([[$this->plugin(['page_id' => $html])->afterGetMeta($pageProvider, $meta), 'content'], [$this->plugin(['block_id' => $block])->afterGetMeta($blockProvider, $meta), 'general']] as [$htmlMeta, $fieldset]) {
            $children = $htmlMeta[$fieldset]['children'];
            $this->assertFalse($children['content']['arguments']['data']['config']['visible']);
            $this->assertStringContainsString('the shop does not show', $children[VisualContentField::NOTE]['arguments']['data']['config']['content']);
        }

        $emptyMeta = $this->plugin(['page_id' => $empty])->afterGetMeta($pageProvider, $meta)['content']['children'];
        $this->assertFalse($emptyMeta['content']['arguments']['data']['config']['visible']);
        $this->assertStringContainsString('no content yet', $emptyMeta[VisualContentField::NOTE]['arguments']['data']['config']['content']);
        $newMeta = $this->plugin([])->afterGetMeta($pageProvider, $meta)['content']['children'];
        $this->assertFalse($newMeta['content']['arguments']['data']['config']['visible']);
        $this->assertStringContainsString('Save and edit visually', $newMeta[VisualContentField::NOTE]['arguments']['data']['config']['content']);

        $this->document(EntityType::Page, $html);
        $this->document(EntityType::Block, $block);
        $pageMeta = $this->plugin(['page_id' => $html])->afterGetMeta($pageProvider, $meta);
        $blockMeta = $this->plugin(['block_id' => $block])->afterGetMeta($blockProvider, $meta);

        foreach ([[$pageMeta, 'content'], [$blockMeta, 'general']] as [$changed, $fieldset]) {
            $children = $changed[$fieldset]['children'];
            $this->assertFalse($children['content']['arguments']['data']['config']['visible']);
            $note = $children[VisualContentField::NOTE]['arguments']['data']['config'];
            $this->assertSame('Magento_Ui/js/form/components/html', $note['component']);
            $this->assertStringContainsString('edited visually', $note['content']);
        }
    }

    public function testAnHtmlEntityGetsConvertToVisualOnItsForm(): void
    {
        $html = (int) $this->fixtures->page()->getId();
        $data = $this->button(\Shubo\Content\Block\Adminhtml\ConvertToVisualPageButton::class, ['page_id' => $html])->getButtonData();
        $this->assertSame('Convert to visual', (string) $data['label']);
        $this->assertStringContainsString('deleteConfirm(', $data['on_click'], 'A POST with the form key, after a confirmation.');
        $this->assertStringContainsString('shubo_content/convert/index/type/cms-page/id/' . $html . '/back/form/', self::js($data['on_click']));

        $this->document(EntityType::Page, $html);
        $this->assertSame([], $this->button(\Shubo\Content\Block\Adminhtml\ConvertToVisualPageButton::class, ['page_id' => $html])->getButtonData(), 'Not once it is visual.');
        $empty = (int) $this->fixtures->page(['content' => ''])->getId();
        $this->assertSame([], $this->button(\Shubo\Content\Block\Adminhtml\ConvertToVisualPageButton::class, ['page_id' => $empty])->getButtonData());
        $other = (int) $this->fixtures->page()->getId();
        $this->assertSame([], $this->button(\Shubo\Content\Block\Adminhtml\ConvertToVisualPageButton::class, ['page_id' => $other], false)->getButtonData(), 'Not without …_edit.');
    }

    public function testThePageFormHidesWhatTheStorefrontDoesNotRead(): void
    {
        $id = (int) $this->fixtures->page()->getId();
        $meta = $this->plugin(['page_id' => $id])->afterGetMeta($this->createStub(PageDataProvider::class), []);

        $this->assertFalse($meta['design']['arguments']['data']['config']['visible']);
        $this->assertFalse($meta['custom_design_update']['arguments']['data']['config']['visible']);
        $this->assertFalse($meta['search_engine_optimisation']['children']['meta_keywords']['arguments']['data']['config']['visible']);
        $this->assertArrayNotHasKey('meta_title', $meta['search_engine_optimisation']['children'], 'Meta title stays.');
        $this->assertArrayNotHasKey('content_heading', $meta['content']['children'] ?? [], 'The page heading stays.');
    }

    public function testSaveAndEditVisuallyIsOnANewFormOnly(): void
    {
        foreach ([[SaveAndEditVisuallyPageButton::class, 'page_id', 'cms_page_form'], [SaveAndEditVisuallyBlockButton::class, 'block_id', 'cms_block_form']] as [$class, $param, $form]) {
            $data = $this->button($class, [])->getButtonData();
            $this->assertSame('Save and edit visually', (string) $data['label']);
            $this->assertSame('', $data['on_click'], 'The form adapter saves; no click handler of its own.');
            $action = $data['data_attribute']['mage-init']['buttonAdapter']['actions'][0];
            $this->assertSame($form . '.' . $form, $action['targetName']);
            $this->assertSame([true, [SaveAndEditVisually::PARAM => '1']], $action['params']);
            $this->assertSame([], $this->button($class, [$param => 5])->getButtonData(), 'Not on a saved one.');
            $this->assertSame([], $this->button($class, [], false)->getButtonData(), 'Not without …_edit.');
        }
    }

    /**
     * @magentoDbIsolation disabled
     */
    public function testAfterSaveTheStoreViewListOpensByItself(): void
    {
        $store = $this->om->get(StoreFixture::class)->apply([]);
        $this->om->get(StoreManagerInterface::class)->reinitStores();
        $page = $this->fixtures->page();
        try {
            $page->setStoreId([0])->setStores([0])->save();
            $id = (int) $page->getId();
            $plain = $this->button(EditVisuallyPageButton::class, ['page_id' => $id])->getButtonData();
            $this->assertArrayNotHasKey('Shubo_Content/js/open-on-load', $plain['data_attribute']['mage-init']);
            $opened = $this->button(EditVisuallyPageButton::class, ['page_id' => $id, SaveAndEditVisually::STORE_LIST_PARAM => 1])->getButtonData();
            $this->assertArrayHasKey('Shubo_Content/js/open-on-load', $opened['data_attribute']['mage-init']);
            $this->assertArrayHasKey('dropdown', $opened['data_attribute']['mage-init']);
        } finally {
            $page->delete();
            $this->om->get(StoreFixture::class)->revert($store);
            $this->om->get(StoreManagerInterface::class)->reinitStores();
        }
    }

    /** The click handler with its JavaScript escapes undone. */
    private static function js(string $handler): string
    {
        return (string) json_decode('"' . str_replace('"', '\\"', $handler) . '"');
    }

    private function button(string $class, array $params, bool $allowed = true): object
    {
        $request = $this->om->create(RequestInterface::class);
        $request->setParams($params);
        $authorization = $this->createStub(AuthorizationInterface::class);
        $authorization->method('isAllowed')->willReturn($allowed);
        return $this->om->create($class, ['request' => $request, 'authorization' => $authorization]);
    }

    private function plugin(array $params): VisualContentField
    {
        $request = $this->om->create(RequestInterface::class);
        $request->setParams($params);
        return $this->om->create(VisualContentField::class, ['request' => $request]);
    }

    private function document(EntityType $type, int $id): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $this->om->get(\Shubo\Content\Model\DocumentService::class)
            ->saveDraft($type, $id, ContentFixtures::tree('A'), 1, 0, $admin);
    }
}
