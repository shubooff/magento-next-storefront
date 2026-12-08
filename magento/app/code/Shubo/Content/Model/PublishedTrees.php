<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Framework\App\ResourceConnection;
use Shubo\Content\Model\Data\PublishedTree;

/**
 * Reads the published trees of pages or blocks, for the storefront's GraphQL fields (`Shubo_ContentGraphQl`; spec
 * 04, section 3.2). It reads only the published columns: a draft is never returned, whatever the document holds.
 * No permission is checked, because a published tree is what visitors see anyway; the caller decides whether the
 * page or block itself is visible (core's resolvers answer only active entities of the store).
 */
class PublishedTrees
{
    public function __construct(private readonly ResourceConnection $resource)
    {
    }

    /**
     * @param int[] $ids
     * @return array<int, PublishedTree> by entity ID; an entity without a published tree is absent
     */
    public function forEntities(EntityType $type, array $ids): array
    {
        $ids = array_values(array_unique(array_map('intval', $ids)));
        if ($ids === []) {
            return [];
        }
        $db = $this->resource->getConnection();
        $select = $db->select()
            ->from(
                ['d' => $this->resource->getTableName(DocumentService::DOCUMENTS)],
                ['entity_id', 'published_json', 'published_schema_version', 'published_at']
            )
            ->joinLeft(
                ['r' => $this->resource->getTableName(DocumentService::REVISIONS)],
                'r.revision_id = d.published_revision_id',
                ['revision_no']
            )
            ->where('d.entity_type = ?', $type->value)
            ->where('d.entity_id IN (?)', $ids)
            ->where('d.published_json IS NOT NULL');
        $trees = [];
        foreach ($db->fetchAll($select) as $row) {
            $trees[(int) $row['entity_id']] = new PublishedTree(
                (string) $row['published_json'],
                (int) ($row['published_schema_version'] ?? 1),
                $row['revision_no'] === null ? null : (int) $row['revision_no'],
                // Written in UTC by DocumentService::publish().
                str_replace(' ', 'T', (string) $row['published_at']) . 'Z'
            );
        }
        return $trees;
    }
}
