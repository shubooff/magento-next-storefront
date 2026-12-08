<?php
declare(strict_types=1);

namespace Shubo\ContentGraphQl\Model\Resolver;

use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Query\ResolverInterface;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;

/** `CmsPage.page_id` and `CmsBlock.block_id`: core reads them but does not expose them (spec 04, section 3.2). */
class EntityId implements ResolverInterface
{
    /**
     * @param array<string, mixed>|null $value
     * @param array<string, mixed>|null $args
     */
    public function resolve(Field $field, $context, ResolveInfo $info, ?array $value = null, ?array $args = null): ?int
    {
        return ParentEntity::of($info, $value)[1] ?? null;
    }
}
