<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\Cms\Test\Fixture\Page as PageFixture;
use Magento\Framework\App\Request\Http as HttpRequest;
use Magento\Framework\Data\Form\FormKey;
use Magento\Framework\Message\MessageInterface;
use Magento\TestFramework\TestCase\AbstractBackendController;
use Shubo\Content\Controller\Adminhtml\Convert\MassPage;
use Shubo\Content\Model\DocumentPresence;
use Shubo\Content\Model\DocumentService;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Plugin\Adminhtml\SaveAndEditVisually;
use Shubo\Content\Test\Integration\Support\ContentFixtures;

/**
 * Convert to visual through the admin router (spec 04, section 3.6): the row action and the mass action with their
 * messages, and "Save and edit visually" on a new page's form.
 *
 * @magentoAppArea adminhtml
 * @magentoDbIsolation enabled
 */
class AdminConvertControllerTest extends AbstractBackendController
{
    protected $resource = 'Shubo_Content::page_edit';
    protected $httpMethod = HttpRequest::METHOD_POST;

    private int $html;

    protected function setUp(): void
    {
        parent::setUp();
        $this->html = (int) $this->_objectManager->get(PageFixture::class)
            ->apply(['content' => '<p>Old <b>HTML</b></p>{{widget type="Some\\Widget"}}'])->getId();
        $this->uri = 'backend/shubo_content/convert/index/type/cms-page/id/' . $this->html;
        $this->getRequest()->setPostValue('form_key', $this->_objectManager->get(FormKey::class)->getFormKey());
    }

    public function testTheRowActionMakesADraftAndListsWhatWasNotCarriedOver(): void
    {
        $this->getRequest()->setMethod(HttpRequest::METHOD_POST);
        $this->dispatch($this->uri);

        $this->assertRedirect($this->stringContains('cms/page/index'));
        $this->assertTrue($this->_objectManager->get(DocumentPresence::class)->exists(EntityType::Page, $this->html));
        $this->assertSessionMessages(
            $this->callback(static fn (array $messages): bool => count($messages) === 1 && str_contains($messages[0], 'unpublished draft of 1 block')),
            MessageInterface::TYPE_SUCCESS
        );
        $this->assertSessionMessages(
            $this->callback(static fn (array $messages): bool => count($messages) === 1 && str_contains($messages[0], 'The {{widget}} directive (Some\\Widget)')),
            MessageInterface::TYPE_NOTICE
        );
    }

    public function testFromTheFormItReturnsToTheForm(): void
    {
        $this->getRequest()->setMethod(HttpRequest::METHOD_POST);
        $this->dispatch('backend/shubo_content/convert/index/type/cms-page/id/' . $this->html . '/back/form');
        $this->assertRedirect($this->stringContains('cms/page/edit/page_id/' . $this->html));
        $this->assertTrue($this->_objectManager->get(DocumentPresence::class)->exists(EntityType::Page, $this->html));
    }

    public function testConvertingAgainIsRefused(): void
    {
        $admin = (new ContentFixtures())->admin(ContentFixtures::ALL);
        $this->_objectManager->get(DocumentService::class)->saveDraft(EntityType::Page, $this->html, ContentFixtures::tree('A'), 1, 0, $admin);
        (new ContentFixtures())->resetAcl();

        $this->getRequest()->setMethod(HttpRequest::METHOD_POST);
        $this->dispatch($this->uri);

        $this->assertSessionMessages(
            $this->equalTo(['Convert to visual was refused: It already has visual content.']),
            MessageInterface::TYPE_ERROR
        );
    }

    public function testTheMassActionConvertsHtmlRowsAndCountsTheRest(): void
    {
        $empty = (int) $this->_objectManager->get(PageFixture::class)->apply(['content' => ''])->getId();
        $this->getRequest()->setMethod(HttpRequest::METHOD_POST)->setPostValue([
            'form_key' => $this->_objectManager->get(FormKey::class)->getFormKey(),
            'namespace' => 'cms_page_listing',
            'selected' => [$this->html, $empty],
        ]);
        $this->dispatch('backend/shubo_content/convert/massPage');

        $this->assertRedirect($this->stringContains('cms/page/index'));
        $presence = $this->_objectManager->get(DocumentPresence::class);
        $this->assertTrue($presence->exists(EntityType::Page, $this->html));
        $this->assertFalse($presence->exists(EntityType::Page, $empty));
        $this->assertSessionMessages(
            $this->callback(static fn (array $messages): bool => in_array("1 ticked row(s) were skipped: they are not HTML.", $messages, true)),
            MessageInterface::TYPE_NOTICE
        );
    }

    public function testTheMassActionConvertsAtMostItsLimitInOneRequest(): void
    {
        $ids = [$this->html];
        for ($i = 0; $i < MassPage::LIMIT; $i++) {
            $ids[] = (int) $this->_objectManager->get(PageFixture::class)->apply(['content' => '<p>Page ' . $i . '</p>'])->getId();
        }
        $this->getRequest()->setMethod(HttpRequest::METHOD_POST)->setPostValue([
            'form_key' => $this->_objectManager->get(FormKey::class)->getFormKey(),
            'namespace' => 'cms_page_listing',
            'selected' => $ids,
        ]);
        $this->dispatch('backend/shubo_content/convert/massPage');

        $presence = $this->_objectManager->get(DocumentPresence::class);
        $converted = array_filter($ids, static fn (int $id): bool => $presence->exists(EntityType::Page, $id));
        $this->assertCount(MassPage::LIMIT, $converted);
        $this->assertSessionMessages(
            $this->callback(static fn (array $messages): bool => in_array(
                '1 more HTML row(s) were not converted: at most 50 are converted at a time. Tick them again to convert them.',
                $messages,
                true
            )),
            MessageInterface::TYPE_NOTICE
        );
    }

    /**
     * @magentoConfigFixture default_store web/secure/base_link_url https://shop.example/
     */
    public function testSaveAndEditVisuallyOpensTheEditorOfTheNewPage(): void
    {
        $this->getRequest()->setMethod(HttpRequest::METHOD_POST)->setPostValue([
            'form_key' => $this->_objectManager->get(FormKey::class)->getFormKey(),
            'title' => 'A new page',
            'identifier' => 'a-new-page-' . uniqid(),
            'is_active' => 1,
            'store_id' => [1],
            'content' => '',
            SaveAndEditVisually::PARAM => '1',
        ]);
        $this->dispatch('backend/cms/page/save');

        $this->assertRedirect($this->matchesRegularExpression('#shubo_content/editor/launch/type/cms-page/id/\d+/store/1/#'));
    }

    public function testWithoutTheFlagSaveKeepsCoresAnswer(): void
    {
        $this->getRequest()->setMethod(HttpRequest::METHOD_POST)->setPostValue([
            'form_key' => $this->_objectManager->get(FormKey::class)->getFormKey(),
            'title' => 'Another page',
            'identifier' => 'another-page-' . uniqid(),
            'is_active' => 1,
            'store_id' => [1],
            'content' => '',
        ]);
        $this->dispatch('backend/cms/page/save');

        $this->assertRedirect($this->logicalNot($this->stringContains('shubo_content')));
    }
}
