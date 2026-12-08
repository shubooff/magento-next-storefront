<?php
declare(strict_types=1);

namespace Shubo\Content\Plugin\Adminhtml;

use Magento\Framework\Data\Collection\AbstractDb;
use Magento\Framework\View\Element\UiComponent\DataProvider\CollectionFactory;
use Shubo\Content\Model\ContentStatus;
use Shubo\Content\Model\EntityType;

/**
 * The Pages and Blocks lists read each row's content status, last publish and last edit in the same query as the
 * page of rows (spec 04, section 3.6): the document, its published revision and the draft's admin are joined to
 * core's grid collection, and the new columns are mapped so the list can filter and sort by them.
 */
class ListingStatusColumns
{
    private const SOURCES = [
        'cms_page_listing_data_source' => [EntityType::Page, 'page_id'],
        'cms_block_listing_data_source' => [EntityType::Block, 'block_id'],
    ];

    public function __construct(private readonly ContentStatus $status)
    {
    }

    public function afterGetReport(CollectionFactory $subject, $collection, $requestName)
    {
        if (!isset(self::SOURCES[$requestName]) || !$collection instanceof AbstractDb) {
            return $collection;
        }
        [$type, $idColumn] = self::SOURCES[$requestName];
        foreach ($this->status->joinTo($collection->getSelect(), $type, $idColumn) as $alias => $expression) {
            $collection->addFilterToMap($alias, $expression);
        }
        return $collection;
    }
}
