<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Framework\App\ResourceConnection;

/**
 * Whether a page or block uses blocks, which means its document row exists (spec 04, section 3.1).
 */
class DocumentPresence
{
    public function __construct(private readonly ResourceConnection $resource)
    {
    }

    public function exists(EntityType $type, int $id): bool
    {
        $db = $this->resource->getConnection();
        return (bool) $db->fetchOne(
            $db->select()
                ->from($this->resource->getTableName(DocumentService::DOCUMENTS), ['document_id'])
                ->where('entity_type = ?', $type->value)
                ->where('entity_id = ?', $id)
        );
    }
}
