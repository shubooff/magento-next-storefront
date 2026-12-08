<?php
declare(strict_types=1);

namespace Shubo\ContentGraphQl\Model\Resolver;

use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
use Shubo\Content\Model\EntityType;

/**
 * Which page or block a field of `CmsPage` or `CmsBlock` belongs to. Core's resolvers (`cmsPage`, `cmsBlocks`, and
 * `route` through the same page data provider) put `page_id` or `block_id` in the value they return.
 */
final class ParentEntity
{
    /**
     * @param array<string, mixed>|null $value
     * @return array{0: EntityType, 1: int}|null
     */
    public static function of(ResolveInfo $info, ?array $value): ?array
    {
        [$type, $key] = match ($info->parentType->name) {
            'CmsPage' => [EntityType::Page, 'page_id'],
            'CmsBlock' => [EntityType::Block, 'block_id'],
            default => [null, null],
        };
        if ($type === null || !isset($value[$key]) || !is_numeric($value[$key]) || (int) $value[$key] < 1) {
            return null;
        }
        return [$type, (int) $value[$key]];
    }
}
