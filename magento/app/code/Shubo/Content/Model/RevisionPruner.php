<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\App\ResourceConnection;

/**
 * Keeps the newest revisions of each document (`shubo_content/revisions/keep`, 50; spec 04, section 3.1). The
 * published revision is never removed, however old.
 */
class RevisionPruner
{
    public const CONFIG_KEEP = 'shubo_content/revisions/keep';

    public function __construct(
        private readonly ResourceConnection $resource,
        private readonly ScopeConfigInterface $config
    ) {
    }

    /**
     * @return int the number of revisions removed
     */
    public function prune(?int $keep = null): int
    {
        $keep = max(1, $keep ?? (int) $this->config->getValue(self::CONFIG_KEEP));
        $db = $this->resource->getConnection();
        $revisions = $this->resource->getTableName(DocumentService::REVISIONS);
        $documents = $this->resource->getTableName(DocumentService::DOCUMENTS);
        $over = $db->fetchCol(
            $db->select()->from($revisions, ['document_id'])
                ->group('document_id')
                ->having('COUNT(*) > ?', $keep)
        );
        $removed = 0;
        foreach ($over as $documentId) {
            $oldestKept = (int) $db->fetchOne(
                $db->select()->from($revisions, ['revision_no'])
                    ->where('document_id = ?', (int) $documentId)
                    ->order('revision_no DESC')
                    ->limit(1, $keep - 1)
            );
            $where = ['document_id = ?' => (int) $documentId, 'revision_no < ?' => $oldestKept];
            $published = $db->fetchOne(
                $db->select()->from($documents, ['published_revision_id'])->where('document_id = ?', (int) $documentId)
            );
            if ($published !== false && $published !== null) {
                $where['revision_id <> ?'] = (int) $published;
            }
            $removed += $db->delete($revisions, $where);
        }
        return $removed;
    }
}
