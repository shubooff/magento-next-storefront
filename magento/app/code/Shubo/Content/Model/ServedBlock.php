<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Framework\App\ResourceConnection;
use Magento\Store\Model\Store;

/**
 * The block the shop serves for an identifier in a store view (spec 04, sections 3.6 and 4.6): an active block of the
 * identifier assigned to the store view, else one assigned to All Store Views, as Magento's own block loading orders
 * them (`Magento\Cms\Model\ResourceModel\Block::_getLoadSelect`, store ID descending); the lowest ID among equals.
 * `Shubo_ContentGraphQl` makes `cmsBlocks` answer with it, and Shop areas shows it.
 */
class ServedBlock
{
    public function __construct(private readonly ResourceConnection $resource)
    {
    }

    public function id(string $identifier, int $storeId): ?int
    {
        $db = $this->resource->getConnection();
        $id = $db->fetchOne(
            $db->select()
                ->from(['b' => $this->resource->getTableName('cms_block')], ['block_id'])
                ->join(['bs' => $this->resource->getTableName('cms_block_store')], 'bs.block_id = b.block_id', [])
                ->where('b.identifier = ?', $identifier)
                ->where('b.is_active = ?', 1)
                ->where('bs.store_id IN (?)', [$storeId, Store::DEFAULT_STORE_ID])
                ->order(['bs.store_id DESC', 'b.block_id ASC'])
                ->limit(1)
        );
        return $id === false ? null : (int) $id;
    }
}
