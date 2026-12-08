<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Exception\NotAllowedException;
use Shubo\Content\Model\Action;
use Shubo\Content\Model\CmsEntities;
use Shubo\Content\Model\DocumentService;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Model\Permissions;
use Shubo\Content\Test\Integration\Support\ContentFixtures;
use Shubo\Content\Test\Integration\Support\RecordingEventManager;

/**
 * Each permission of spec 04, section 3.4, through the document service, with admins whose roles allow exactly
 * the resources named.
 *
 * @magentoDbIsolation enabled
 */
class PermissionsTest extends TestCase
{
    private ContentFixtures $fixtures;
    private DocumentService $service;
    private Permissions $permissions;

    protected function setUp(): void
    {
        $om = Bootstrap::getObjectManager();
        $this->fixtures = new ContentFixtures();
        $entities = $om->create(CmsEntities::class, ['eventManager' => new RecordingEventManager()]);
        $this->service = $om->create(DocumentService::class, ['entities' => $entities]);
        $this->permissions = $om->get(Permissions::class);
    }

    public function testEachResourceAllowsExactlyItsActionOnItsType(): void
    {
        foreach (EntityType::cases() as $type) {
            foreach (Action::cases() as $granted) {
                $admin = $this->fixtures->admin([$type->resource($granted)]);
                foreach (EntityType::cases() as $askedType) {
                    foreach (Action::cases() as $asked) {
                        $this->assertSame(
                            $askedType === $type && $asked === $granted,
                            $this->permissions->isAllowed($admin, $askedType, $asked),
                            sprintf('%s asked for %s on %s', $type->resource($granted), $asked->value, $askedType->value)
                        );
                    }
                }
                $this->assertSame(
                    ['edit' => $granted === Action::Edit, 'publish' => $granted === Action::Publish, 'restore' => $granted === Action::Restore],
                    $this->permissions->summary($admin, $type)
                );
            }
        }
    }

    public function testEditAllowsLoadingSavingDiscardingAndReadingRevisionsOnly(): void
    {
        $id = (int) $this->fixtures->page()->getId();
        $this->seedPublishedPage($id);
        $editor = $this->fixtures->admin(['Shubo_Content::page_edit']);

        $lock = $this->service->get(EntityType::Page, $id, $editor)->getLockVersion();
        $lock = $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Edited'), 1, $lock, $editor)->getLockVersion();
        $lock = $this->service->discardDraft(EntityType::Page, $id, $lock, $editor)->getLockVersion();
        $this->assertSame(1, $this->service->listRevisions(EntityType::Page, $id, 1, $editor)->getTotal());
        $this->assertSame(1, $this->service->getRevision(EntityType::Page, $id, 1, $editor)->getRevision());
        $lock = $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Edited'), 1, $lock, $editor)->getLockVersion();

        $this->assertRefused(fn () => $this->service->publish(EntityType::Page, $id, $lock, $editor), 'publish');
        $this->assertRefused(fn () => $this->service->restore(EntityType::Page, $id, 1, $lock, $editor), 'restore');
    }

    public function testPublishNeedsThePublishPermission(): void
    {
        $id = (int) $this->fixtures->page()->getId();
        $admin = $this->fixtures->admin(['Shubo_Content::page_edit', 'Shubo_Content::page_publish']);
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('One'), 1, 0, $admin);

        $this->assertSame(1, $this->service->publish(EntityType::Page, $id, 1, $admin)->getRevision());
        $this->assertRefused(fn () => $this->service->restore(EntityType::Page, $id, 1, 1, $admin), 'restore');
    }

    public function testRestoreNeedsTheRestorePermission(): void
    {
        $id = (int) $this->fixtures->page()->getId();
        $this->seedPublishedPage($id);
        $admin = $this->fixtures->admin(['Shubo_Content::page_edit', 'Shubo_Content::page_restore']);

        $this->assertSame(2, $this->service->restore(EntityType::Page, $id, 1, 1, $admin)->getLockVersion());
        $this->assertRefused(fn () => $this->service->publish(EntityType::Page, $id, 2, $admin), 'publish');
    }

    public function testPublishAndRestoreWithoutEditAreRefusedOnlyByWhatTheyNeed(): void
    {
        // The role editor ticks parents with children; a role assembled by hand may not. Each action checks only
        // its own resource.
        $id = (int) $this->fixtures->page()->getId();
        $this->seedPublishedPage($id);
        $admin = $this->fixtures->admin(['Shubo_Content::page_restore']);
        $this->assertRefused(fn () => $this->service->get(EntityType::Page, $id, $admin), 'get');
        $this->assertSame(2, $this->service->restore(EntityType::Page, $id, 1, 1, $admin)->getLockVersion());
    }

    public function testPagePermissionsDoNotReachBlocksAndTheOtherWayRound(): void
    {
        $page = (int) $this->fixtures->page()->getId();
        $block = (int) $this->fixtures->block()->getId();
        $pagesOnly = $this->fixtures->admin(['Shubo_Content::page_edit', 'Shubo_Content::page_publish', 'Shubo_Content::page_restore']);
        $blocksOnly = $this->fixtures->admin(['Shubo_Content::block_edit', 'Shubo_Content::block_publish', 'Shubo_Content::block_restore']);

        $this->service->saveDraft(EntityType::Page, $page, ContentFixtures::tree('P'), 1, 0, $pagesOnly);
        $this->service->saveDraft(EntityType::Block, $block, ContentFixtures::tree('B'), 1, 0, $blocksOnly);
        $this->assertRefused(fn () => $this->service->get(EntityType::Block, $block, $pagesOnly), 'block by page editor');
        $this->assertRefused(fn () => $this->service->get(EntityType::Page, $page, $blocksOnly), 'page by block editor');
    }

    public function testCoreCmsPermissionsAloneAllowNothing(): void
    {
        $id = (int) $this->fixtures->page()->getId();
        $admin = $this->fixtures->admin(['Magento_Cms::page', 'Magento_Cms::save', 'Magento_Cms::block']);
        $this->assertRefused(fn () => $this->service->get(EntityType::Page, $id, $admin), 'get');
    }

    public function testARoleWithoutRulesForTheseResourcesIsDenied(): void
    {
        // A restricted role saved before the module was installed (Magento 2.4.9 denies resources without a rule).
        $admin = $this->fixtures->admin(['Magento_Cms::page', 'Magento_Cms::save', ...ContentFixtures::ALL]);
        $this->fixtures->forgetModuleRules($admin);
        foreach (Action::cases() as $action) {
            $this->assertFalse($this->permissions->isAllowed($admin, EntityType::Page, $action), $action->value);
        }
    }

    public function testTheAdministratorsRoleMayDoEverything(): void
    {
        $admin = $this->fixtures->admin(['Magento_Backend::all']);
        foreach (EntityType::cases() as $type) {
            $this->assertSame(['edit' => true, 'publish' => true, 'restore' => true], $this->permissions->summary($admin, $type));
        }
    }

    public function testAnInactiveAdminMayDoNothing(): void
    {
        $id = (int) $this->fixtures->page()->getId();
        $admin = $this->fixtures->admin(ContentFixtures::ALL, false);
        $this->assertRefused(fn () => $this->service->get(EntityType::Page, $id, $admin), 'get');
    }

    public function testRemovingAPermissionTakesEffectOnTheNextCall(): void
    {
        $id = (int) $this->fixtures->page()->getId();
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('One'), 1, 0, $admin);
        $this->service->publish(EntityType::Page, $id, 1, $admin);
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Two'), 1, 1, $admin);

        $admin = $this->fixtures->setResources($admin, ['Shubo_Content::page_edit']);

        $this->assertRefused(fn () => $this->service->publish(EntityType::Page, $id, 2, $admin), 'publish');
        $this->assertSame(3, $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Three'), 1, 2, $admin)->getLockVersion());
    }

    public function testTwoAdminsInOneProcessAreEachAskedAboutTheirOwnRole(): void
    {
        $publisher = $this->fixtures->admin(['Shubo_Content::page_edit', 'Shubo_Content::page_publish']);
        $editor = $this->fixtures->admin(['Shubo_Content::page_edit']);
        $this->assertTrue($this->permissions->isAllowed($publisher, EntityType::Page, Action::Publish));
        $this->assertFalse($this->permissions->isAllowed($editor, EntityType::Page, Action::Publish));
        $this->assertTrue($this->permissions->isAllowed($editor, EntityType::Page, Action::Edit));
        $this->assertTrue($this->permissions->isAllowed($publisher, EntityType::Page, Action::Publish));
    }

    private function seedPublishedPage(int $id): void
    {
        $owner = $this->fixtures->admin(ContentFixtures::ALL);
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Published'), 1, 0, $owner);
        $this->service->publish(EntityType::Page, $id, 1, $owner);
    }

    private function assertRefused(callable $attempt, string $what): void
    {
        try {
            $attempt();
            $this->fail("$what was allowed");
        } catch (NotAllowedException) {
            $this->addToAssertionCount(1);
        }
    }
}
