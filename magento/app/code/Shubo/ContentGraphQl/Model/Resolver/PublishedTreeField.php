<?php
declare(strict_types=1);

namespace Shubo\ContentGraphQl\Model\Resolver;

use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Query\Resolver\Value;
use Magento\Framework\GraphQl\Query\Resolver\ValueFactory;
use Magento\Framework\GraphQl\Query\ResolverInterface;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
use Shubo\Content\Model\Data\PublishedTree;
use Shubo\ContentGraphQl\Model\PublishedTreeBatch;

/**
 * `blocks_json`, `blocks_version`, `blocks_revision` and `updated_at` of `CmsPage` and `CmsBlock`: the published
 * tree only, never a draft (spec 04, section 3.2). Null when the page or block has never been published.
 */
class PublishedTreeField implements ResolverInterface
{
    public function __construct(
        private readonly PublishedTreeBatch $batch,
        private readonly ValueFactory $valueFactory
    ) {
    }

    /**
     * @param array<string, mixed>|null $value
     * @param array<string, mixed>|null $args
     */
    public function resolve(Field $field, $context, ResolveInfo $info, ?array $value = null, ?array $args = null): ?Value
    {
        $entity = ParentEntity::of($info, $value);
        if ($entity === null) {
            return null;
        }
        [$type, $id] = $entity;
        $this->batch->add($type, $id);
        $name = $field->getName();
        return $this->valueFactory->create(fn () => self::read($this->batch->get($type, $id), $name));
    }

    public static function read(?PublishedTree $tree, string $field): string|int|null
    {
        if ($tree === null) {
            return null;
        }
        return match ($field) {
            'blocks_json' => $tree->json,
            'blocks_version' => $tree->schemaVersion,
            'blocks_revision' => $tree->revision,
            'updated_at' => $tree->publishedAt,
            default => null,
        };
    }
}
