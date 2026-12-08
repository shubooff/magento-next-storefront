<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Cms\Model\Block;
use Magento\Cms\Model\Page;
use Magento\Framework\App\ResourceConnection;

/**
 * Publishes a block tree for an installer, by no admin (Shubo_E2eFixtures' fixtures, Shubo_DemoContent's demo
 * content): written as DocumentService::publish writes a publish (a revision under the installer's name, the
 * published copy, no draft, a raised lock version so an open editor reloads), then the entity's cache is cleaned as a
 * publish cleans it. Nothing is written when the published tree is already the one given and there is no draft.
 */
class TreeInstaller
{
    public const PUBLISHED = 'published';

    public const UNCHANGED = 'unchanged';

    /** The installer's `$mayReplace` refused: the document is kept as it is (an editor changed it). */
    public const KEPT = 'kept';

    public function __construct(
        private readonly ResourceConnection $resource,
        private readonly TreeValidator $validator,
        private readonly CmsEntities $entities
    ) {
    }

    /**
     * @param callable(array<string, mixed>, ?string): bool|null $mayReplace given the locked document row and the
     *        author of its published revision (null when it has none), whether the installer may replace it; not
     *        called for an entity with no document yet. Null: always.
     * @return string self::PUBLISHED, self::UNCHANGED or self::KEPT
     */
    public function publish(
        EntityType $type,
        Page|Block $entity,
        string $json,
        int $schemaVersion,
        string $author,
        ?callable $mayReplace = null
    ): string {
        $this->validator->validate($json);
        $db = $this->resource->getConnection();
        $documents = $this->resource->getTableName(DocumentService::DOCUMENTS);
        $revisions = $this->resource->getTableName(DocumentService::REVISIONS);
        $key = ['entity_type' => $type->value, 'entity_id' => (int) $entity->getId()];
        // Read under a row lock inside the transaction, as DocumentService::publish does, so an editor's save that
        // lands meanwhile waits rather than being overwritten unseen.
        $select = $db->select()->from($documents)
            ->where('entity_type = ?', $key['entity_type'])->where('entity_id = ?', $key['entity_id'])
            ->forUpdate(true);
        $now = gmdate('Y-m-d H:i:s');
        $db->beginTransaction();
        try {
            $row = $db->fetchRow($select);
            if ($row !== false && $row['draft_json'] === null && $row['published_json'] === $json
                && (int) $row['published_schema_version'] === $schemaVersion) {
                $db->commit();
                return self::UNCHANGED;
            }
            if ($row !== false && $mayReplace !== null && !$mayReplace($row, $this->author($row))) {
                $db->commit();
                return self::KEPT;
            }
            if ($row === false) {
                $db->insert($documents, $key + ['schema_version' => $schemaVersion, 'lock_version' => 0]);
                $row = $db->fetchRow($select);
            }
            $documentId = (int) $row['document_id'];
            $revisionNo = 1 + (int) $db->fetchOne(
                $db->select()->from($revisions, ['MAX(revision_no)'])->where('document_id = ?', $documentId)
            );
            $db->insert($revisions, [
                'document_id' => $documentId,
                'revision_no' => $revisionNo,
                'content_json' => $json,
                'schema_version' => $schemaVersion,
                'author_id' => null,
                'author_name' => $author,
                'note' => null,
                'created_at' => $now,
            ]);
            $db->update($documents, [
                'schema_version' => $schemaVersion,
                'draft_json' => null,
                'lock_version' => (int) $row['lock_version'] + 1,
                'published_json' => $json,
                'published_schema_version' => $schemaVersion,
                'published_revision_id' => (int) $db->lastInsertId($revisions),
                'published_at' => $now,
                'published_by' => null,
            ], ['document_id = ?' => $documentId]);
            $db->commit();
        } catch (\Throwable $e) {
            $db->rollBack();
            throw $e;
        }
        $this->entities->cleanCache($entity);
        return self::PUBLISHED;
    }

    /**
     * The name on the document's published revision, or null when nothing is published.
     *
     * @param array<string, mixed> $row
     */
    private function author(array $row): ?string
    {
        if ($row['published_revision_id'] === null) {
            return null;
        }
        $db = $this->resource->getConnection();
        $name = $db->fetchOne($db->select()
            ->from($this->resource->getTableName(DocumentService::REVISIONS), ['author_name'])
            ->where('revision_id = ?', (int) $row['published_revision_id']));
        return $name === false ? null : (string) $name;
    }
}
