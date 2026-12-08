<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\Framework\App\ResourceConnection;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Cron\PruneRevisions;
use Shubo\Content\Model\CmsEntities;
use Shubo\Content\Model\DocumentService;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Model\RevisionPruner;
use Shubo\Content\Test\Integration\Support\ContentFixtures;
use Shubo\Content\Test\Integration\Support\RecordingEventManager;

/**
 * The revision prune (spec 04, section 3.1): the newest revisions per document stay, and so does the published one.
 *
 * @magentoDbIsolation enabled
 */
class RevisionPrunerTest extends TestCase
{
    private ContentFixtures $fixtures;
    private DocumentService $service;
    private RevisionPruner $pruner;

    protected function setUp(): void
    {
        $om = Bootstrap::getObjectManager();
        $this->fixtures = new ContentFixtures();
        $entities = $om->create(CmsEntities::class, ['eventManager' => new RecordingEventManager()]);
        $this->service = $om->create(DocumentService::class, ['entities' => $entities]);
        $this->pruner = $om->get(RevisionPruner::class);
    }

    public function testKeepsTheNewestRevisionsOfEachDocument(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $busy = (int) $this->fixtures->page()->getId();
        $quiet = (int) $this->fixtures->page()->getId();
        $this->publishTimes($busy, 6, $admin);
        $this->publishTimes($quiet, 2, $admin);

        $this->assertSame(3, $this->pruner->prune(3));

        $this->assertSame([6, 5, 4], $this->revisionNumbers($busy, $admin));
        $this->assertSame([2, 1], $this->revisionNumbers($quiet, $admin));
        $this->assertSame(0, $this->pruner->prune(3), 'A second run removes nothing.');
        // Numbers keep counting after a prune.
        $this->publishTimes($busy, 1, $admin, 6);
        $this->assertSame([7, 6, 5, 4], $this->revisionNumbers($busy, $admin));
    }

    public function testNeverRemovesThePublishedRevision(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $id = (int) $this->fixtures->page()->getId();
        $this->publishTimes($id, 4, $admin);
        // Published revision 1 (not reachable through the service, which always publishes the newest).
        $resource = Bootstrap::getObjectManager()->get(ResourceConnection::class);
        $db = $resource->getConnection();
        $revisions = $resource->getTableName(DocumentService::REVISIONS);
        $documents = $resource->getTableName(DocumentService::DOCUMENTS);
        $first = (int) $db->fetchOne(
            $db->select()->from(['r' => $revisions], ['revision_id'])
                ->join(['d' => $documents], 'd.document_id = r.document_id', [])
                ->where('d.entity_type = ?', EntityType::Page->value)->where('d.entity_id = ?', $id)
                ->where('r.revision_no = 1')
        );
        $db->update($documents, ['published_revision_id' => $first], ['entity_type = ?' => 'cms_page', 'entity_id = ?' => $id]);

        $this->assertSame(2, $this->pruner->prune(1));

        $this->assertSame([4, 1], $this->revisionNumbers($id, $admin));
    }

    public function testTheCronKeepsFiftyByDefault(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $id = (int) $this->fixtures->page()->getId();
        $this->publishTimes($id, 52, $admin);

        Bootstrap::getObjectManager()->get(PruneRevisions::class)->execute();

        $numbers = $this->revisionNumbers($id, $admin, 3);
        $this->assertCount(50, $numbers);
        $this->assertSame(52, $numbers[0]);
        $this->assertSame(3, end($numbers));
    }

    private function publishTimes(int $id, int $times, \Magento\User\Model\User $admin, int $lock = 0): void
    {
        for ($i = 0; $i < $times; $i++) {
            $lock = $this->service->saveDraft(EntityType::Page, $id, ContentFixtures::tree('v' . $lock), 1, $lock, $admin)
                ->getLockVersion();
            $this->service->publish(EntityType::Page, $id, $lock, $admin);
        }
    }

    /**
     * @return int[]
     */
    private function revisionNumbers(int $id, \Magento\User\Model\User $admin, int $pages = 1): array
    {
        $numbers = [];
        for ($page = 1; $page <= $pages; $page++) {
            foreach ($this->service->listRevisions(EntityType::Page, $id, $page, $admin)->getItems() as $revision) {
                $numbers[] = $revision->getRevision();
            }
        }
        return $numbers;
    }
}
