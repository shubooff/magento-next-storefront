<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Model\Resolver;

use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Exception\GraphQlInputException;
use Magento\Framework\GraphQl\Query\ResolverInterface;
use Magento\Framework\GraphQl\Query\Uid;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
use Magento\Store\Model\StoreManagerInterface;
use Shubo\HeadlessGraphQl\Model\StorefrontUrlList;

/**
 * `storefrontUrls(type, after_id, page_size)`: one keyset page of the store's canonical URLs (spec 08 section 5).
 */
class StorefrontUrls implements ResolverInterface
{
    public const MAX_PAGE_SIZE = 1000;

    private const TYPES = [
        'PRODUCT' => StorefrontUrlList::PRODUCT,
        'CATEGORY' => StorefrontUrlList::CATEGORY,
        'CMS_PAGE' => StorefrontUrlList::CMS_PAGE,
    ];

    public function __construct(
        private readonly StorefrontUrlList $list,
        private readonly StoreManagerInterface $storeManager,
        private readonly Uid $uid,
    ) {
    }

    /**
     * @param array<string, mixed>|null $value
     * @param array<string, mixed>|null $args
     * @return array{items: list<array<string, mixed>>, last_id: ?int, has_more: bool}
     */
    public function resolve(Field $field, $context, ResolveInfo $info, ?array $value = null, ?array $args = null): array
    {
        $pageSize = (int) ($args['page_size'] ?? 500);
        if ($pageSize < 1 || $pageSize > self::MAX_PAGE_SIZE) {
            throw new GraphQlInputException(__('page_size must be between 1 and %1.', self::MAX_PAGE_SIZE));
        }
        $afterId = (int) ($args['after_id'] ?? 0);
        if ($afterId < 0) {
            throw new GraphQlInputException(__('after_id must not be negative.'));
        }
        $type = $args['type'] ?? null;
        if ($type !== null && !isset(self::TYPES[$type])) {
            throw new GraphQlInputException(__('Unknown type.'));
        }
        $entityTypes = $type === null ? array_values(self::TYPES) : [self::TYPES[$type]];

        $store = $context->getExtensionAttributes()->getStore();
        $storeId = (int) $store->getId();
        $rootCategoryId = (int) $this->storeManager->getGroup($store->getStoreGroupId())->getRootCategoryId();

        $rows = $this->list->fetch($storeId, $rootCategoryId, $entityTypes, $afterId, $pageSize + 1);
        $hasMore = count($rows) > $pageSize;
        $rows = array_slice($rows, 0, $pageSize);
        $typeNames = array_flip(self::TYPES);
        $items = array_map(fn (array $row) => [
            'id' => $row['id'],
            'type' => $typeNames[$row['entity_type']],
            'relative_url' => $row['request_path'],
            'entity_id' => $row['entity_id'],
            'entity_uid' => $this->uid->encode((string) $row['entity_id']),
            'updated_at' => self::isoUtc($row['updated_at']),
            'is_home' => $row['is_home'],
        ], $rows);

        return [
            'items' => $items,
            'last_id' => $items === [] ? null : $items[array_key_last($items)]['id'],
            'has_more' => $hasMore,
        ];
    }

    /** Magento's connection runs in UTC, so a stored "Y-m-d H:i:s" is UTC. */
    private static function isoUtc(?string $value): ?string
    {
        if ($value === null || $value === '' || str_starts_with($value, '0000')) {
            return null;
        }
        $time = \DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $value, new \DateTimeZone('UTC'));
        return $time === false ? null : $time->format('Y-m-d\TH:i:s\Z');
    }
}
