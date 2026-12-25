<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\Catalog\Model\Category;
use Magento\Catalog\Model\Product\Attribute\Source\Status;
use Magento\Catalog\Model\Product\Visibility;
use Magento\Catalog\Test\Fixture\Category as CategoryFixture;
use Magento\Catalog\Test\Fixture\Product as ProductFixture;
use Magento\Cms\Model\ResourceModel\Page as PageResource;
use Magento\Eav\Model\Config as EavConfig;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Exception\InvalidDocumentException;
use Shubo\Content\Exception\NothingToPublishException;
use Shubo\Content\Exception\StaleLockException;
use Shubo\Content\Model\BlockPlaces;
use Shubo\Content\Model\CmsEntities;
use Shubo\Content\Model\DocumentService;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Model\TreeValidator;
use Shubo\Content\Test\Integration\Support\ContentFixtures;
use Shubo\Content\Test\Integration\Support\RecordingEventManager;

/**
 * Draft, publish, discard, revisions, restore and the lock (spec 04, sections 3.1 and 3.3), against the test
 * database, with an admin who may do everything. Permissions are PermissionsTest's.
 *
 * @magentoDbIsolation enabled
 */
class DocumentServiceTest extends TestCase
{
    private ContentFixtures $fixtures;
    private RecordingEventManager $events;
    private DocumentService $service;

    protected function setUp(): void
    {
        $om = Bootstrap::getObjectManager();
        $this->fixtures = new ContentFixtures();
        $this->events = new RecordingEventManager();
        $entities = $om->create(CmsEntities::class, ['eventManager' => $this->events]);
        $this->service = $om->create(DocumentService::class, ['entities' => $entities]);
    }

    public function testAPageWithoutADocumentLoadsAsAnEmptyTree(): void
    {
        $page = $this->fixtures->page();
        $document = $this->service->get(EntityType::Page, (int) $page->getId(), $this->fixtures->admin(ContentFixtures::ALL));

        $this->assertSame('cms-page', $document->getType());
        $this->assertSame((int) $page->getId(), $document->getId());
        $this->assertSame($page->getTitle(), $document->getTitle());
        $this->assertSame($page->getIdentifier(), $document->getIdentifier());
        $this->assertTrue($document->getIsActive());
        $this->assertNull($document->getContentHeading());
        $this->assertNull($document->getMetaDescription());
        $this->assertSame(TreeValidator::EMPTY_TREE, $document->getJson());
        $this->assertSame(0, $document->getLockVersion());
        $this->assertSame(1, $document->getSchemaVersion());
        $this->assertFalse($document->getHasUnpublishedChanges());
        $this->assertNull($document->getPublishedRevision());
        $this->assertNull($document->getPublishedAt());
        $this->assertSame(0, $this->documentRows());
    }

    public function testADisabledPagesDraftLoadsWithItsHeadingAndDescription(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        // The page fixture cannot set the active flag (PageInterface has no getIsActive), so it is saved after.
        $page = $this->fixtures->page([
            'content_heading' => ' Winter sale ',
            'meta_description' => ' Until the end of January. ',
        ]);
        $page->setIsActive(false);
        Bootstrap::getObjectManager()->get(PageResource::class)->save($page);
        $id = (int) $page->getId();
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Draft'), 1, 0, $admin);

        $document = $this->service->get(EntityType::Page, $id, $admin);

        $this->assertFalse($document->getIsActive());
        $this->assertSame('Winter sale', $document->getContentHeading());
        $this->assertSame('Until the end of January.', $document->getMetaDescription());
        $this->assertSame(ContentFixtures::tree('Draft'), $document->getJson());
        $this->assertTrue($document->getHasUnpublishedChanges());
        $this->assertNull($document->getPublishedRevision());
    }

    public function testABlockHasNoHeadingOrDescription(): void
    {
        $block = $this->fixtures->block();
        $document = $this->service->get(EntityType::Block, (int) $block->getId(), $this->fixtures->admin(ContentFixtures::ALL));

        $this->assertSame('cms-block', $document->getType());
        $this->assertNull($document->getContentHeading());
        $this->assertNull($document->getMetaDescription());
        $this->assertSame([], $document->getUsedOn());
    }

    public function testABlocksDocumentNamesTheCategoriesThenTheProductsThatShowIt(): void
    {
        $id = (int) $this->fixtures->block()->getId();
        $om = Bootstrap::getObjectManager();
        $om->get(ProductFixture::class)->apply(['name' => 'Linen shirt', 'content_block' => $id]);
        $om->get(CategoryFixture::class)->apply(['name' => 'Men', 'landing_page' => $id]);
        $om->get(CategoryFixture::class)->apply(['name' => 'Linen', 'landing_page' => $id]);
        // These select it too, and the store shows it on none of them.
        $root = $om->get(CategoryFixture::class)->apply(['name' => 'Another root', 'parent_id' => 1]);
        foreach (
            [['is_active' => false], ['display_mode' => Category::DM_PRODUCT], ['parent_id' => (int) $root->getId()]] as $n => $hidden
        ) {
            $om->get(CategoryFixture::class)->apply(['name' => 'Accessories ' . $n, 'landing_page' => $id] + $hidden);
        }
        foreach ([['status' => Status::STATUS_DISABLED], ['visibility' => Visibility::VISIBILITY_NOT_VISIBLE]] as $n => $hidden) {
            $om->get(ProductFixture::class)->apply(['name' => 'Belt ' . $n, 'content_block' => $id] + $hidden);
        }

        $uses = $this->service->get(EntityType::Block, $id, $this->fixtures->admin(ContentFixtures::ALL))->getUsedOn();

        $this->assertSame(
            [['category', 2, ['Linen', 'Men']], ['product', 1, ['Linen shirt']]],
            array_map(static fn ($use): array => [$use->getKind(), $use->getCount(), $use->getNames()], $uses)
        );
    }

    public function testABlocksDocumentLoadsWithoutTheProductAttribute(): void
    {
        $id = (int) $this->fixtures->block()->getId();
        $om = Bootstrap::getObjectManager();
        $om->get(CategoryFixture::class)->apply(['name' => 'Men', 'landing_page' => $id]);
        // As in a shop without Shubo_ContentGraphQl, whose patch adds `content_block`.
        $eav = $this->createStub(EavConfig::class);
        $eav->method('getAttribute')->willReturnCallback(
            static fn ($type, $code) => $code === 'content_block' ? null : $om->get(EavConfig::class)->getAttribute($type, $code)
        );

        $uses = $om->create(BlockPlaces::class, ['eavConfig' => $eav])->of($id);

        $this->assertSame(['category'], array_map(static fn ($use): string => $use->getKind(), $uses));
    }

    public function testSavingDraftsCreatesTheDocumentAndRaisesTheLockVersion(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $id = (int) $this->fixtures->page()->getId();

        $first = $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('One'), 1, 0, $admin);
        $this->assertSame(1, $first->getLockVersion());
        $this->assertMatchesRegularExpression('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/', $first->getSavedAt());
        $second = $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Two'), 2, 1, $admin);
        $this->assertSame(2, $second->getLockVersion());

        $document = $this->service->get(EntityType::Page, $id, $admin);
        $this->assertSame(ContentFixtures::tree('Two'), $document->getJson());
        $this->assertSame(2, $document->getSchemaVersion());
        $this->assertSame(2, $document->getLockVersion());
        $this->assertTrue($document->getHasUnpublishedChanges());
        $this->assertSame($second->getSavedAt(), $document->getDraftUpdatedAt());
        $this->assertNull($document->getPublishedRevision());
        $this->assertSame(1, $this->documentRows());
        $this->assertSame([], $this->events->dispatched, 'A draft save emits no cache tag (spec 04, check 3).');
        $row = $this->documentRow(EntityType::Page, $id);
        $this->assertSame((int) $admin->getId(), (int) $row['draft_updated_by']);
        $this->assertNull($row['published_json']);
    }

    public function testAnInvalidTreeIsRejectedAndNothingIsWritten(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $id = (int) $this->fixtures->page()->getId();
        try {
            $this->service->saveDraft(EntityType::Page, $id, '{"root":{},"content":[{"type":"Hero","props":{}}]}', 1, 0, $admin);
            $this->fail('An invalid tree was saved.');
        } catch (InvalidDocumentException) {
            $this->assertSame(0, $this->documentRows());
        }
    }

    public function testAPageOrBlockThatDoesNotExistIsNotFound(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $this->expectException(NoSuchEntityException::class);
        $this->service->saveDraft(EntityType::Block, 32000, ContentFixtures::tree('x'), 1, 0, $admin);
    }

    public function testAStaleLockVersionIsAConflictForEveryDraftWriteAndPublish(): void
    {
        $alice = $this->fixtures->admin(ContentFixtures::ALL);
        $bob = $this->fixtures->admin(ContentFixtures::ALL);
        $id = (int) $this->fixtures->page()->getId();
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Base'), 1, 0, $alice);
        $this->service->publish(EntityType::Page, $id, 1, $alice);

        // Both load lock version 1; Alice saves first.
        $this->assertSame(1, $this->service->get(EntityType::Page, $id, $bob)->getLockVersion());
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Alice'), 1, 1, $alice);

        $attempts = [
            'save' => fn () => $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Bob'), 1, 1, $bob),
            'first save' => fn () => $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Bob'), 1, 0, $bob),
            'publish' => fn () => $this->service->publish(EntityType::Page, $id, 1, $bob),
            'discard' => fn () => $this->service->discardDraft(EntityType::Page, $id, 1, $bob),
            'restore' => fn () => $this->service->restore(EntityType::Page, $id, 1, 1, $bob),
        ];
        foreach ($attempts as $name => $attempt) {
            try {
                $attempt();
                $this->fail("$name with a stale lock version succeeded");
            } catch (StaleLockException $e) {
                $this->assertSame(2, $e->currentLockVersion, $name);
            }
        }
        $this->assertSame(ContentFixtures::tree('Alice'), $this->service->get(EntityType::Page, $id, $bob)->getJson());

        // "Overwrite" in the editor: saving again with the current lock version.
        $this->assertSame(3, $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Bob'), 1, 2, $bob)->getLockVersion());
    }

    public function testPublishingAddsARevisionCopiesTheDraftAndCleansThePagesCache(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $page = $this->fixtures->page();
        $id = (int) $page->getId();
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Live'), 3, 0, $admin);

        $published = $this->service->publish(EntityType::Page, $id, 1, $admin, '  First version  ');

        $this->assertSame(1, $published->getRevision());
        $this->assertSame(1, $published->getLockVersion(), 'Publishing leaves the lock version.');
        $this->assertSame([['cms_p_' . $id]], $this->events->cleanedTags());
        $document = $this->service->get(EntityType::Page, $id, $admin);
        $this->assertSame(ContentFixtures::tree('Live'), $document->getJson());
        $this->assertSame(3, $document->getSchemaVersion());
        $this->assertFalse($document->getHasUnpublishedChanges());
        $this->assertSame(1, $document->getPublishedRevision());
        $this->assertSame($published->getPublishedAt(), $document->getPublishedAt());
        $row = $this->documentRow(EntityType::Page, $id);
        $this->assertNull($row['draft_json']);
        $this->assertSame(ContentFixtures::tree('Live'), $row['published_json']);
        $this->assertSame(3, (int) $row['published_schema_version']);
        $this->assertSame((int) $admin->getId(), (int) $row['published_by']);
        $revision = $this->service->getRevision(EntityType::Page, $id, 1, $admin);
        $this->assertSame(ContentFixtures::tree('Live'), $revision->getJson());
        $this->assertSame($admin->getUserName(), $revision->getAuthorName());
        $this->assertSame('First version', $revision->getNote());
        $this->assertTrue($revision->getIsPublished());

        // A second publish needs new changes.
        $this->expectException(NothingToPublishException::class);
        $this->service->publish(EntityType::Page, $id, 1, $admin);
    }

    public function testPublishingABlockCleansItsIdAndIdentifierTags(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $block = $this->fixtures->block();
        $id = (int) $block->getId();
        $this->service->saveDraft(EntityType::Block, $id, ContentFixtures::tree('Footer'), 1, 0, $admin);
        $this->service->publish(EntityType::Block, $id, 1, $admin);

        $this->assertSame([['cms_b_' . $id, 'cms_b_' . $block->getIdentifier()]], $this->events->cleanedTags());
        $this->assertSame('cms-block', $this->service->get(EntityType::Block, $id, $admin)->getType());
    }

    public function testADraftEqualToThePublishedTreeIsNoUnpublishedChange(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $id = (int) $this->fixtures->page()->getId();
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Live'), 1, 0, $admin);
        $this->service->publish(EntityType::Page, $id, 1, $admin);

        // Saving the live tree again, and restoring the live revision, leave nothing to publish.
        $this->assertSame(2, $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Live'), 1, 1, $admin)->getLockVersion());
        $this->assertFalse($this->service->get(EntityType::Page, $id, $admin)->getHasUnpublishedChanges());
        $this->assertNull($this->documentRow(EntityType::Page, $id)['draft_json']);
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Other'), 1, 2, $admin);
        $restored = $this->service->restore(EntityType::Page, $id, 1, 3, $admin);
        $this->assertFalse($restored->getHasUnpublishedChanges());
        $this->assertSame(ContentFixtures::tree('Live'), $restored->getJson());
        // The same tree under another schema version is a change.
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Live'), 2, 4, $admin);
        $this->assertTrue($this->service->get(EntityType::Page, $id, $admin)->getHasUnpublishedChanges());
        $this->service->discardDraft(EntityType::Page, $id, 5, $admin);

        $this->expectException(NothingToPublishException::class);
        $this->service->publish(EntityType::Page, $id, 6, $admin);
    }

    public function testNothingToPublishWithoutADocument(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $this->expectException(NothingToPublishException::class);
        $this->service->publish(EntityType::Page, (int) $this->fixtures->page()->getId(), 0, $admin);
    }

    public function testDiscardingFallsBackToThePublishedTree(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $id = (int) $this->fixtures->page()->getId();
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Live'), 1, 0, $admin);
        $this->service->publish(EntityType::Page, $id, 1, $admin);
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Unwanted'), 2, 1, $admin);

        $document = $this->service->discardDraft(EntityType::Page, $id, 2, $admin);

        $this->assertSame(ContentFixtures::tree('Live'), $document->getJson());
        $this->assertSame(1, $document->getSchemaVersion());
        $this->assertSame(3, $document->getLockVersion());
        $this->assertFalse($document->getHasUnpublishedChanges());
        $this->assertSame(1, $document->getPublishedRevision());
        $this->assertSame([['cms_p_' . $id]], $this->events->cleanedTags(), 'Only the publish cleaned the cache.');
    }

    public function testDiscardingBeforeTheFirstPublishLeavesAnEmptyTree(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $id = (int) $this->fixtures->page()->getId();
        $this->assertSame(0, $this->service->discardDraft(EntityType::Page, $id, 0, $admin)->getLockVersion());
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Draft'), 1, 0, $admin);

        $document = $this->service->discardDraft(EntityType::Page, $id, 1, $admin);

        $this->assertSame(TreeValidator::EMPTY_TREE, $document->getJson());
        $this->assertSame(2, $document->getLockVersion());
        $this->assertFalse($document->getHasUnpublishedChanges());
    }

    public function testRestoringCopiesARevisionIntoTheDraftAndTheNextPublishMakesItLive(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $id = (int) $this->fixtures->page()->getId();
        $lock = 0;
        foreach (['First', 'Second', 'Third'] as $n => $title) {
            $lock = $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree($title), $n + 1, $lock, $admin)
                ->getLockVersion();
            $this->service->publish(EntityType::Page, $id, $lock, $admin, $title);
        }

        $list = $this->service->listRevisions(EntityType::Page, $id, 1, $admin);
        $this->assertSame(3, $list->getTotal());
        $this->assertSame([3, 2, 1], array_map(fn ($r) => $r->getRevision(), $list->getItems()));
        $this->assertSame([true, false, false], array_map(fn ($r) => $r->getIsPublished(), $list->getItems()));
        $this->assertSame(['Third', 'Second', 'First'], array_map(fn ($r) => $r->getNote(), $list->getItems()));
        $this->assertNull($list->getItems()[0]->getJson(), 'A list carries no trees.');
        $this->assertSame([], $this->service->listRevisions(EntityType::Page, $id, 2, $admin)->getItems());

        $restored = $this->service->restore(EntityType::Page, $id, 1, $lock, $admin);

        $this->assertSame(ContentFixtures::tree('First'), $restored->getJson());
        $this->assertSame(1, $restored->getSchemaVersion());
        $this->assertSame($lock + 1, $restored->getLockVersion());
        $this->assertTrue($restored->getHasUnpublishedChanges());
        $this->assertSame(3, $restored->getPublishedRevision(), 'Restoring does not publish.');
        $this->assertSame(ContentFixtures::tree('Third'), $this->documentRow(EntityType::Page, $id)['published_json']);
        $this->assertCount(3, $this->events->cleanedTags());

        $published = $this->service->publish(EntityType::Page, $id, $lock + 1, $admin);
        $this->assertSame(4, $published->getRevision());
        $this->assertSame(ContentFixtures::tree('First'), $this->documentRow(EntityType::Page, $id)['published_json']);
    }

    public function testAMissingRevisionIsNotFound(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $id = (int) $this->fixtures->page()->getId();
        $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('Only'), 1, 0, $admin);
        $this->service->publish(EntityType::Page, $id, 1, $admin);
        foreach ([
            fn () => $this->service->getRevision(EntityType::Page, $id, 2, $admin),
            fn () => $this->service->restore(EntityType::Page, $id, 2, 1, $admin),
            fn () => $this->service->getRevision(EntityType::Page, (int) $this->fixtures->page()->getId(), 1, $admin),
        ] as $i => $attempt) {
            try {
                $attempt();
                $this->fail("attempt $i found a revision");
            } catch (NoSuchEntityException) {
                $this->addToAssertionCount(1);
            }
        }
    }

    private function documentRows(): int
    {
        $resource = Bootstrap::getObjectManager()->get(ResourceConnection::class);
        $db = $resource->getConnection();
        return (int) $db->fetchOne($db->select()->from($resource->getTableName(DocumentService::DOCUMENTS), ['COUNT(*)']));
    }

    /**
     * @return array<string, mixed>
     */
    private function documentRow(EntityType $type, int $id): array
    {
        $resource = Bootstrap::getObjectManager()->get(ResourceConnection::class);
        $db = $resource->getConnection();
        return $db->fetchRow(
            $db->select()->from($resource->getTableName(DocumentService::DOCUMENTS))
                ->where('entity_type = ?', $type->value)->where('entity_id = ?', $id)
        );
    }
}
