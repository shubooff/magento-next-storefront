<?php
declare(strict_types=1);

namespace Shubo\ContentGraphQl\Model;

use Magento\Framework\ObjectManager\ResetAfterRequestInterface;
use Shubo\Content\Model\Data\PublishedTree;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Model\PublishedTrees;

/**
 * The request-scoped provider the field resolvers read from (spec 04, section 3.2): resolvers add the pages and
 * blocks they need, and the first one to read loads every pending one in one query per entity type, so `cmsBlocks`
 * with ten blocks and four fields each reads the database once.
 *
 * What is loaded is kept only until the next request starts adding: a process that answers several requests (a
 * test, an application server) never answers one of them with a tree read for an earlier one.
 */
class PublishedTreeBatch implements ResetAfterRequestInterface
{
    /** @var array<string, array<int, true>> */
    private array $pending = [];
    /** @var array<string, array<int, PublishedTree|null>> */
    private array $loaded = [];
    private bool $readSinceAdd = false;

    public function __construct(private readonly PublishedTrees $trees)
    {
    }

    public function add(EntityType $type, int $id): void
    {
        if ($this->readSinceAdd) {
            // A new round of resolving: what was read before may be stale.
            $this->loaded = [];
            $this->readSinceAdd = false;
        }
        if (!array_key_exists($id, $this->loaded[$type->value] ?? [])) {
            $this->pending[$type->value][$id] = true;
        }
    }

    public function get(EntityType $type, int $id): ?PublishedTree
    {
        $this->readSinceAdd = true;
        if (!array_key_exists($id, $this->loaded[$type->value] ?? [])) {
            $this->pending[$type->value][$id] = true;
            $this->load();
        }
        return $this->loaded[$type->value][$id];
    }

    public function _resetState(): void
    {
        $this->pending = [];
        $this->loaded = [];
        $this->readSinceAdd = false;
    }

    private function load(): void
    {
        foreach ($this->pending as $typeValue => $ids) {
            $type = EntityType::from($typeValue);
            $trees = $this->trees->forEntities($type, array_keys($ids));
            foreach (array_keys($ids) as $id) {
                $this->loaded[$typeValue][$id] = $trees[$id] ?? null;
            }
        }
        $this->pending = [];
    }
}
