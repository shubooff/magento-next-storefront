<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Admin;

use Shubo\Content\Model\EntityType;

/**
 * The pages and blocks saved in this request, so "Save and edit visually" knows the ID a new entity got (spec 04,
 * section 3.6). Filled by `Observer/RecordSavedEntity.php`; shared, so one instance per request.
 */
class SavedEntities
{
    /** @var array<string, int> */
    private array $saved = [];

    public function record(EntityType $type, int $id): void
    {
        $this->saved[$type->value] = $id;
    }

    public function last(EntityType $type): ?int
    {
        return $this->saved[$type->value] ?? null;
    }
}
