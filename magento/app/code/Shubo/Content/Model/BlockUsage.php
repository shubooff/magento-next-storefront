<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Eav\Model\Config as EavConfig;
use Magento\Framework\App\ResourceConnection;

/**
 * Where blocks are used (spec 04, section 3.6, "Used on"): the categories whose `landing_page` and the products
 * whose `content_block` select a block, in any store view, each counted once. One query for a page of blocks.
 */
class BlockUsage
{
    public const NAMES = 10;

    /** [entity type, attribute selecting the block, label] */
    private const SELECTORS = [
        'category' => ['catalog_category', 'landing_page'],
        'product' => ['catalog_product', 'content_block'],
    ];

    public function __construct(
        private readonly ResourceConnection $resource,
        private readonly EavConfig $eavConfig
    ) {
    }

    /**
     * @param int[] $blockIds
     * @return array<int, array{category: array{count: int, names: string[]}, product: array{count: int, names: string[]}}>
     */
    public function of(array $blockIds): array
    {
        $blockIds = array_values(array_unique(array_filter(array_map('intval', $blockIds), static fn (int $id) => $id > 0)));
        if ($blockIds === []) {
            return [];
        }
        $db = $this->resource->getConnection();
        $parts = [];
        foreach (self::SELECTORS as $kind => [$entityType, $code]) {
            $selector = $this->attributeId($entityType, $code);
            $name = $this->attributeId($entityType, 'name');
            if ($selector === null || $name === null) {
                continue;
            }
            $values = $this->resource->getTableName($entityType . '_entity_int');
            $names = $this->resource->getTableName($entityType . '_entity_varchar');
            $used = $db->select()->distinct()
                ->from($values, ['block_id' => 'value', 'entity_id'])
                ->where('attribute_id = ?', $selector)
                ->where('value IN (?)', $blockIds);
            $parts[] = $db->select()
                ->from(['used' => $used], [
                    'block_id',
                    'kind' => new \Zend_Db_Expr($db->quote($kind)),
                    'name' => new \Zend_Db_Expr("COALESCE(name.value, CONCAT('#', used.entity_id))"),
                    'pos' => new \Zend_Db_Expr('ROW_NUMBER() OVER (PARTITION BY used.block_id ORDER BY name.value, used.entity_id)'),
                    'total' => new \Zend_Db_Expr('COUNT(*) OVER (PARTITION BY used.block_id)'),
                ])
                ->joinLeft(
                    ['name' => $names],
                    $db->quoteInto('name.entity_id = used.entity_id AND name.store_id = 0 AND name.attribute_id = ?', $name),
                    []
                );
        }
        $usage = [];
        foreach ($blockIds as $id) {
            $usage[$id] = ['category' => ['count' => 0, 'names' => []], 'product' => ['count' => 0, 'names' => []]];
        }
        if ($parts === []) {
            return $usage;
        }
        $rows = $db->fetchAll(
            $db->select()
                ->from(['uses' => $db->select()->union($parts, \Magento\Framework\DB\Select::SQL_UNION_ALL)])
                ->where('uses.pos <= ?', self::NAMES)
                ->order(['uses.block_id', 'uses.kind', 'uses.pos'])
        );
        foreach ($rows as $row) {
            $entry = &$usage[(int) $row['block_id']][$row['kind']];
            $entry['count'] = (int) $row['total'];
            $entry['names'][] = (string) $row['name'];
            unset($entry);
        }
        return $usage;
    }

    /** "2 categories: Women, Men · 1 product: Linen shirt", or empty when unused. */
    public static function describe(?array $usage): string
    {
        if ($usage === null) {
            return '';
        }
        $parts = [];
        foreach (['category' => ['%1 category', '%1 categories'], 'product' => ['%1 product', '%1 products']] as $kind => $forms) {
            $count = $usage[$kind]['count'];
            if ($count === 0) {
                continue;
            }
            $names = implode(', ', $usage[$kind]['names']) . ($count > self::NAMES ? ', …' : '');
            $parts[] = sprintf('%s: %s', __($count === 1 ? $forms[0] : $forms[1], $count), $names);
        }
        return implode(' · ', $parts);
    }

    private function attributeId(string $entityType, string $code): ?int
    {
        $attribute = $this->eavConfig->getAttribute($entityType, $code);
        return $attribute && $attribute->getId() ? (int) $attribute->getId() : null;
    }
}
