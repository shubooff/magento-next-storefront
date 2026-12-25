<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Framework\App\ResourceConnection;
use Magento\Framework\DB\Adapter\AdapterInterface;
use Magento\Framework\DB\Adapter\DuplicateException;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\User\Model\User;
use Shubo\Content\Exception\InvalidDocumentException;
use Shubo\Content\Exception\NothingToPublishException;
use Shubo\Content\Exception\NotAllowedException;
use Shubo\Content\Exception\StaleLockException;
use Shubo\Content\Model\Data\BlockUse;
use Shubo\Content\Model\Data\Document;
use Shubo\Content\Model\Data\DraftSaved;
use Shubo\Content\Model\Data\Published;
use Shubo\Content\Model\Data\Revision;
use Shubo\Content\Model\Data\RevisionList;

/**
 * Drafts, publishing, discarding, revisions and restoring of a page's or block's tree (spec 04, sections 3.1, 3.3
 * and 3.4). Every method checks the acting admin's permission first, then that the page or block exists.
 *
 * Storage: `draft_json` holds unpublished changes and is NULL when there are none, so loading falls back to the
 * published tree. Every draft write (save, discard, restore) must send the current `lock_version` and raises it;
 * publish checks it too but leaves it, because the content the editor holds does not change. A publish adds a
 * revision; a restore copies a revision into the draft and the next publish makes it live.
 */
class DocumentService
{
    public const DOCUMENTS = 'shubo_content_document';
    public const REVISIONS = 'shubo_content_revision';
    public const REVISIONS_PAGE_SIZE = 20;
    private const MAX_NOTE = 255;

    public function __construct(
        private readonly ResourceConnection $resource,
        private readonly Permissions $permissions,
        private readonly TreeValidator $validator,
        private readonly CmsEntities $entities,
        private readonly BlockUsage $blockUsage
    ) {
    }

    /**
     * @throws NotAllowedException|NoSuchEntityException
     */
    public function get(EntityType $type, int $id, User $user): Document
    {
        $this->permissions->assertAllowed($user, $type, Action::Edit);
        return $this->document($type, $id);
    }

    /**
     * @throws NotAllowedException|NoSuchEntityException|InvalidDocumentException|StaleLockException
     */
    public function saveDraft(
        EntityType $type,
        int $id,
        string $json,
        int $schemaVersion,
        int $lockVersion,
        User $user
    ): DraftSaved {
        $this->permissions->assertAllowed($user, $type, Action::Edit);
        $this->entities->load($type, $id);
        $this->validator->validate($json);
        if ($schemaVersion < 1 || $schemaVersion > 65535) {
            throw new InvalidDocumentException(__('The schema version must be between 1 and 65535.'));
        }
        $now = gmdate('Y-m-d H:i:s');
        $lock = $this->writeDraft($type, $id, $lockVersion, [
            'draft_json' => $json,
            'schema_version' => $schemaVersion,
            'draft_updated_at' => $now,
            'draft_updated_by' => (int) $user->getId(),
        ]);
        return new DraftSaved($lock, self::iso($now));
    }

    /**
     * Copies the draft to the published tree and adds a revision, in one transaction; then cleans the page's or
     * block's cache, which reaches Varnish and the storefront (spec 04, section 3.3).
     *
     * @throws NotAllowedException|NoSuchEntityException|StaleLockException|NothingToPublishException|InvalidDocumentException
     */
    public function publish(EntityType $type, int $id, int $lockVersion, User $user, ?string $note = null): Published
    {
        $this->permissions->assertAllowed($user, $type, Action::Publish);
        $model = $this->entities->load($type, $id);
        $note = $note === null || trim($note) === '' ? null : mb_substr(trim($note), 0, self::MAX_NOTE);
        $db = $this->db();
        $now = gmdate('Y-m-d H:i:s');
        $db->beginTransaction();
        try {
            $row = $db->fetchRow(
                $this->selectDocument($type, $id)->forUpdate(true)
            );
            if ($row !== false && (int) $row['lock_version'] !== $lockVersion) {
                throw new StaleLockException((int) $row['lock_version']);
            }
            if ($row === false || $row['draft_json'] === null) {
                if ($row === false && $lockVersion !== 0) {
                    throw new StaleLockException(0);
                }
                throw new NothingToPublishException();
            }
            $this->validator->validate($row['draft_json']);
            $documentId = (int) $row['document_id'];
            $revisionNo = 1 + (int) $db->fetchOne(
                $db->select()->from($this->table(self::REVISIONS), ['MAX(revision_no)'])
                    ->where('document_id = ?', $documentId)
            );
            $db->insert($this->table(self::REVISIONS), [
                'document_id' => $documentId,
                'revision_no' => $revisionNo,
                'content_json' => $row['draft_json'],
                'schema_version' => (int) $row['schema_version'],
                'author_id' => (int) $user->getId(),
                'author_name' => (string) $user->getUserName(),
                'note' => $note,
                'created_at' => $now,
            ]);
            $revisionId = (int) $db->lastInsertId($this->table(self::REVISIONS));
            $db->update($this->table(self::DOCUMENTS), [
                'published_json' => $row['draft_json'],
                'published_schema_version' => (int) $row['schema_version'],
                'published_revision_id' => $revisionId,
                'published_at' => $now,
                'published_by' => (int) $user->getId(),
                'draft_json' => null,
            ], ['document_id = ?' => $documentId]);
            $db->commit();
        } catch (\Throwable $e) {
            $db->rollBack();
            throw $e;
        }
        $this->entities->cleanCache($model);
        return new Published($revisionNo, self::iso($now), $lockVersion);
    }

    /**
     * Drops the unpublished changes: the draft falls back to the published tree (or to an empty tree before the
     * first publish).
     *
     * @throws NotAllowedException|NoSuchEntityException|StaleLockException
     */
    public function discardDraft(EntityType $type, int $id, int $lockVersion, User $user): Document
    {
        $this->permissions->assertAllowed($user, $type, Action::Edit);
        $this->entities->load($type, $id);
        $row = $this->db()->fetchRow($this->selectDocument($type, $id));
        if ($row === false) {
            if ($lockVersion !== 0) {
                throw new StaleLockException(0);
            }
            return $this->document($type, $id);
        }
        $this->writeDraft($type, $id, $lockVersion, [
            'draft_json' => null,
            'schema_version' => (int) ($row['published_schema_version'] ?? $row['schema_version']),
            'draft_updated_at' => gmdate('Y-m-d H:i:s'),
            'draft_updated_by' => (int) $user->getId(),
        ]);
        return $this->document($type, $id);
    }

    /**
     * @throws NotAllowedException|NoSuchEntityException
     */
    public function listRevisions(EntityType $type, int $id, int $page, User $user): RevisionList
    {
        $this->permissions->assertAllowed($user, $type, Action::Edit);
        $this->entities->load($type, $id);
        $page = max(1, $page);
        $row = $this->db()->fetchRow($this->selectDocument($type, $id));
        if ($row === false) {
            return new RevisionList([], 0, $page, self::REVISIONS_PAGE_SIZE);
        }
        $db = $this->db();
        $documentId = (int) $row['document_id'];
        $total = (int) $db->fetchOne(
            $db->select()->from($this->table(self::REVISIONS), ['COUNT(*)'])->where('document_id = ?', $documentId)
        );
        $rows = $db->fetchAll(
            $db->select()
                ->from(
                    $this->table(self::REVISIONS),
                    ['revision_id', 'revision_no', 'schema_version', 'created_at', 'author_name', 'note']
                )
                ->where('document_id = ?', $documentId)
                ->order('revision_no DESC')
                ->limitPage($page, self::REVISIONS_PAGE_SIZE)
        );
        $published = $row['published_revision_id'] === null ? null : (int) $row['published_revision_id'];
        $items = array_map(fn (array $revision) => $this->revision($revision, $published, false), $rows);
        return new RevisionList($items, $total, $page, self::REVISIONS_PAGE_SIZE);
    }

    /**
     * @throws NotAllowedException|NoSuchEntityException
     */
    public function getRevision(EntityType $type, int $id, int $revisionNo, User $user): Revision
    {
        $this->permissions->assertAllowed($user, $type, Action::Edit);
        $this->entities->load($type, $id);
        [$row, $revision] = $this->findRevision($type, $id, $revisionNo);
        $published = $row['published_revision_id'] === null ? null : (int) $row['published_revision_id'];
        return $this->revision($revision, $published, true);
    }

    /**
     * Copies revision N into the draft; publishing it is a separate step (spec 04, section 6).
     *
     * @throws NotAllowedException|NoSuchEntityException|StaleLockException
     */
    public function restore(EntityType $type, int $id, int $revisionNo, int $lockVersion, User $user): Document
    {
        $this->permissions->assertAllowed($user, $type, Action::Restore);
        $this->entities->load($type, $id);
        [, $revision] = $this->findRevision($type, $id, $revisionNo);
        $this->writeDraft($type, $id, $lockVersion, [
            'draft_json' => $revision['content_json'],
            'schema_version' => (int) $revision['schema_version'],
            'draft_updated_at' => gmdate('Y-m-d H:i:s'),
            'draft_updated_by' => (int) $user->getId(),
        ]);
        return $this->document($type, $id);
    }

    /**
     * Writes draft columns if `$lockVersion` is current, creating the document on its first save (lock version
     * 0), and returns the new lock version. A draft equal to the published tree (same JSON and schema version) is
     * stored as NULL: there are no unpublished changes, and a publish would add a duplicate revision.
     *
     * @param array<string, mixed> $values
     * @throws StaleLockException
     */
    private function writeDraft(EntityType $type, int $id, int $lockVersion, array $values): int
    {
        $db = $this->db();
        $table = $this->table(self::DOCUMENTS);
        if ($values['draft_json'] !== null) {
            $published = $db->fetchRow(
                $db->select()->from($table, ['published_json', 'published_schema_version'])
                    ->where('entity_type = ?', $type->value)->where('entity_id = ?', $id)
            );
            if ($published !== false && $published['published_json'] === $values['draft_json']
                && (int) $published['published_schema_version'] === (int) $values['schema_version']) {
                $values['draft_json'] = null;
            }
        }
        if ($lockVersion === 0) {
            try {
                $db->insert($table, $values + [
                    'entity_type' => $type->value,
                    'entity_id' => $id,
                    'lock_version' => 1,
                ]);
                return 1;
            } catch (DuplicateException) {
                throw new StaleLockException($this->currentLockVersion($type, $id));
            }
        }
        $updated = $db->update(
            $table,
            $values + ['lock_version' => new \Zend_Db_Expr('lock_version + 1')],
            ['entity_type = ?' => $type->value, 'entity_id = ?' => $id, 'lock_version = ?' => $lockVersion]
        );
        if ($updated !== 1) {
            throw new StaleLockException($this->currentLockVersion($type, $id));
        }
        return $lockVersion + 1;
    }

    private function currentLockVersion(EntityType $type, int $id): int
    {
        $db = $this->db();
        return (int) $db->fetchOne(
            $db->select()->from($this->table(self::DOCUMENTS), ['lock_version'])
                ->where('entity_type = ?', $type->value)->where('entity_id = ?', $id)
        );
    }

    /**
     * @return array{0: array<string, mixed>, 1: array<string, mixed>} the document row and the revision row
     * @throws NoSuchEntityException
     */
    private function findRevision(EntityType $type, int $id, int $revisionNo): array
    {
        $db = $this->db();
        $row = $db->fetchRow($this->selectDocument($type, $id));
        $revision = $row === false ? false : $db->fetchRow(
            $db->select()->from($this->table(self::REVISIONS))
                ->where('document_id = ?', (int) $row['document_id'])
                ->where('revision_no = ?', $revisionNo)
        );
        if ($revision === false) {
            throw new NoSuchEntityException(__('No revision %1 of %2 %3.', $revisionNo, $type->urlName(), $id));
        }
        return [$row, $revision];
    }

    private function document(EntityType $type, int $id): Document
    {
        $model = $this->entities->load($type, $id);
        $row = $this->db()->fetchRow($this->selectDocument($type, $id));
        $draft = $row === false ? null : $row['draft_json'];
        $published = $row === false ? null : $row['published_json'];
        $revisionNo = null;
        if ($row !== false && $row['published_revision_id'] !== null) {
            $db = $this->db();
            $no = $db->fetchOne(
                $db->select()->from($this->table(self::REVISIONS), ['revision_no'])
                    ->where('revision_id = ?', (int) $row['published_revision_id'])
            );
            $revisionNo = $no === false ? null : (int) $no;
        }
        $schemaVersion = match (true) {
            $draft !== null => (int) $row['schema_version'],
            $published !== null => (int) $row['published_schema_version'],
            default => 1,
        };
        // Only a page has them; a block's are null.
        $heading = trim((string) $model->getData('content_heading'));
        $description = trim((string) $model->getData('meta_description'));
        return new Document(
            $type->urlName(),
            $id,
            (string) $model->getTitle(),
            (string) $model->getIdentifier(),
            (bool) $model->isActive(),
            $heading === '' ? null : $heading,
            $description === '' ? null : $description,
            $type === EntityType::Block ? $this->usedOn($id) : [],
            $draft ?? $published ?? TreeValidator::EMPTY_TREE,
            $schemaVersion,
            $row === false ? 0 : (int) $row['lock_version'],
            $draft !== null,
            $row === false ? null : self::iso($row['draft_updated_at']),
            $revisionNo,
            $row === false ? null : self::iso($row['published_at'])
        );
    }

    /**
     * @return BlockUse[] the categories, then the products
     */
    private function usedOn(int $blockId): array
    {
        $uses = [];
        foreach ($this->blockUsage->of([$blockId])[$blockId] ?? [] as $kind => $use) {
            if ($use['count'] > 0) {
                $uses[] = new BlockUse($kind, $use['count'], $use['names']);
            }
        }
        return $uses;
    }

    /**
     * @param array<string, mixed> $row
     */
    private function revision(array $row, ?int $publishedRevisionId, bool $withJson): Revision
    {
        return new Revision(
            (int) $row['revision_no'],
            $withJson ? (string) $row['content_json'] : null,
            (int) $row['schema_version'],
            (string) self::iso($row['created_at']),
            $row['author_name'] === null ? null : (string) $row['author_name'],
            $row['note'] === null ? null : (string) $row['note'],
            $publishedRevisionId === (int) $row['revision_id']
        );
    }

    private function selectDocument(EntityType $type, int $id): \Magento\Framework\DB\Select
    {
        return $this->db()->select()->from($this->table(self::DOCUMENTS))
            ->where('entity_type = ?', $type->value)
            ->where('entity_id = ?', $id);
    }

    /** Database timestamps are written in UTC (`gmdate`); the API answers ISO 8601. */
    private static function iso(?string $timestamp): ?string
    {
        return $timestamp === null ? null : str_replace(' ', 'T', $timestamp) . 'Z';
    }

    private function db(): AdapterInterface
    {
        return $this->resource->getConnection();
    }

    private function table(string $name): string
    {
        return $this->resource->getTableName($name);
    }
}
