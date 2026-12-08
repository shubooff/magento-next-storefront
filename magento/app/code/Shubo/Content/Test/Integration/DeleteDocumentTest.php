<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\Cms\Api\BlockRepositoryInterface;
use Magento\Cms\Api\PageRepositoryInterface;
use Magento\Framework\App\ResourceConnection;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Model\CmsEntities;
use Shubo\Content\Model\DocumentService;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Test\Integration\Support\ContentFixtures;
use Shubo\Content\Test\Integration\Support\RecordingEventManager;

/**
 * Deleting a page or block deletes its document and revisions, and nothing else (spec 04, section 3.1).
 *
 * @magentoDbIsolation enabled
 */
class DeleteDocumentTest extends TestCase
{
    private ContentFixtures $fixtures;
    private DocumentService $service;

    protected function setUp(): void
    {
        $om = Bootstrap::getObjectManager();
        $this->fixtures = new ContentFixtures();
        $entities = $om->create(CmsEntities::class, ['eventManager' => new RecordingEventManager()]);
        $this->service = $om->create(DocumentService::class, ['entities' => $entities]);
    }

    public function testDeletingAPageRemovesItsDocumentAndRevisions(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $deleted = $this->fixtures->page();
        $kept = $this->fixtures->page();
        $block = $this->fixtures->block();
        // A block with the deleted page's ID must survive: the type is part of the key.
        $this->publish(EntityType::Page, (int) $deleted->getId(), $admin);
        $this->publish(EntityType::Page, (int) $kept->getId(), $admin);
        $this->publish(EntityType::Block, (int) $block->getId(), $admin);
        $sameId = $this->blockWithId((int) $deleted->getId());
        if ($sameId !== null) {
            $this->publish(EntityType::Block, $sameId, $admin);
        }

        Bootstrap::getObjectManager()->get(PageRepositoryInterface::class)->deleteById((int) $deleted->getId());

        $this->assertSame([0, 0], $this->rows(EntityType::Page, (int) $deleted->getId()));
        $this->assertSame([1, 1], $this->rows(EntityType::Page, (int) $kept->getId()));
        $this->assertSame([1, 1], $this->rows(EntityType::Block, (int) $block->getId()));
        if ($sameId !== null) {
            $this->assertSame([1, 1], $this->rows(EntityType::Block, $sameId));
        }
    }

    public function testDeletingABlockRemovesItsDocumentAndRevisions(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $block = $this->fixtures->block();
        $page = $this->fixtures->page();
        $this->publish(EntityType::Block, (int) $block->getId(), $admin);
        $this->publish(EntityType::Page, (int) $page->getId(), $admin);

        Bootstrap::getObjectManager()->get(BlockRepositoryInterface::class)->deleteById((int) $block->getId());

        $this->assertSame([0, 0], $this->rows(EntityType::Block, (int) $block->getId()));
        $this->assertSame([1, 1], $this->rows(EntityType::Page, (int) $page->getId()));
    }

    public function testDeletingAModelDirectlyAlsoRemovesItsDocument(): void
    {
        // The admin's mass delete calls delete() on each model of a collection.
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $page = $this->fixtures->page();
        $this->publish(EntityType::Page, (int) $page->getId(), $admin);

        $page->delete();

        $this->assertSame([0, 0], $this->rows(EntityType::Page, (int) $page->getId()));
    }

    private function publish(EntityType $type, int $id, \Magento\User\Model\User $admin): void
    {
        $this->service->saveDraft($type, $id, ContentFixtures::tree('x'), 1, 0, $admin);
        $this->service->publish($type, $id, 1, $admin);
    }

    private function blockWithId(int $id): ?int
    {
        $resource = Bootstrap::getObjectManager()->get(ResourceConnection::class);
        $db = $resource->getConnection();
        $found = $db->fetchOne(
            $db->select()->from($resource->getTableName('cms_block'), ['block_id'])->where('block_id = ?', $id)
        );
        return $found === false ? null : (int) $found;
    }

    /**
     * @return array{0: int, 1: int} documents and revisions of the entity
     */
    private function rows(EntityType $type, int $id): array
    {
        $resource = Bootstrap::getObjectManager()->get(ResourceConnection::class);
        $db = $resource->getConnection();
        $documents = $resource->getTableName(DocumentService::DOCUMENTS);
        $documentId = $db->fetchOne(
            $db->select()->from($documents, ['document_id'])
                ->where('entity_type = ?', $type->value)->where('entity_id = ?', $id)
        );
        if ($documentId === false) {
            return [0, 0];
        }
        $revisions = (int) $db->fetchOne(
            $db->select()->from($resource->getTableName(DocumentService::REVISIONS), ['COUNT(*)'])
                ->where('document_id = ?', (int) $documentId)
        );
        return [1, $revisions];
    }
}
