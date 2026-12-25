<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Test\Integration;

use Magento\Authorization\Model\ResourceModel\Role\CollectionFactory as RoleCollectionFactory;
use Magento\Cms\Model\PageFactory;
use Magento\Cms\Model\ResourceModel\Page as PageResource;
use Magento\Framework\Exception\InputException;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Model\Action;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Model\Permissions;
use Shubo\E2eFixtures\Model\EditorAccess;

/**
 * The editor tests' own page and admin (P3-8): made, changed and removed without touching anything else.
 *
 * @magentoAppArea adminhtml
 * @magentoDbIsolation disabled
 */
class EditorAccessTest extends TestCase
{
    private EditorAccess $access;

    protected function setUp(): void
    {
        $this->access = Bootstrap::getObjectManager()->create(EditorAccess::class);
    }

    protected function tearDown(): void
    {
        $this->access->deletePage('integration');
        $this->access->deleteEditor();
    }

    public function testAPageIsMadeAgainEmptyAndRemoved(): void
    {
        $first = $this->access->createPage('integration');
        $second = $this->access->createPage('integration');
        self::assertNotSame($first, $second);
        $page = Bootstrap::getObjectManager()->create(PageFactory::class)->create();
        Bootstrap::getObjectManager()->get(PageResource::class)->load($page, $second);
        self::assertSame('e2e-editor-integration', $page->getIdentifier());
        self::assertTrue($page->isActive());
        self::assertSame('', (string) $page->getContentHeading());
        self::assertTrue($this->access->deletePage('integration'));
        self::assertFalse($this->access->deletePage('integration'));
    }

    public function testADisabledPageWithAHeadingAndADescriptionIsMade(): void
    {
        $id = $this->access->createPage('integration', false, 'Integration heading', 'Integration line');
        $page = Bootstrap::getObjectManager()->create(PageFactory::class)->create();
        Bootstrap::getObjectManager()->get(PageResource::class)->load($page, $id);
        self::assertFalse($page->isActive());
        self::assertSame('Integration heading', $page->getContentHeading());
        self::assertSame('Integration line', $page->getMetaDescription());
        self::assertTrue($this->access->deletePage('integration'));
    }

    public function testANameOutsideTheTestPrefixIsRefused(): void
    {
        $this->expectException(InputException::class);
        $this->access->createPage('../home');
    }

    public function testThePublishPermissionIsTakenAwayAndGivenBack(): void
    {
        $permissions = Bootstrap::getObjectManager()->get(Permissions::class);
        $id = $this->access->setEditor(true);
        self::assertSame($id, $this->access->setEditor(true));
        $editor = $this->access->editor();
        self::assertTrue($permissions->isAllowed($editor, EntityType::Page, Action::Edit));
        self::assertTrue($permissions->isAllowed($editor, EntityType::Page, Action::Publish));
        self::assertFalse($permissions->isAllowed($editor, EntityType::Block, Action::Edit));

        $this->access->setEditor(false);
        $editor = $this->access->editor();
        self::assertTrue($permissions->isAllowed($editor, EntityType::Page, Action::Edit));
        self::assertTrue($permissions->isAllowed($editor, EntityType::Page, Action::Restore));
        self::assertFalse($permissions->isAllowed($editor, EntityType::Page, Action::Publish));

        self::assertTrue($this->access->deleteEditor());
        self::assertFalse($this->access->deleteEditor());
    }

    public function testAnAdminLeftWithoutItsRoleIsPutBackInIt(): void
    {
        $permissions = Bootstrap::getObjectManager()->get(Permissions::class);
        $this->access->setEditor(true);
        Bootstrap::getObjectManager()->create(RoleCollectionFactory::class)->create()
            ->addFieldToFilter('role_name', EditorAccess::ROLE_NAME)
            ->getFirstItem()
            ->delete();
        self::assertFalse($permissions->isAllowed($this->access->editor(), EntityType::Page, Action::Edit));

        $this->access->setEditor(false);
        $editor = $this->access->editor();
        self::assertTrue($permissions->isAllowed($editor, EntityType::Page, Action::Edit));
        self::assertFalse($permissions->isAllowed($editor, EntityType::Page, Action::Publish));
    }
}
