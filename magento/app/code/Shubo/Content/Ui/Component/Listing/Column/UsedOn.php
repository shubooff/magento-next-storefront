<?php
declare(strict_types=1);

namespace Shubo\Content\Ui\Component\Listing\Column;

use Magento\Framework\View\Element\UiComponent\ContextInterface;
use Magento\Framework\View\Element\UiComponentFactory;
use Magento\Ui\Component\Listing\Columns\Column;
use Shubo\Content\Model\BlockUsage;

/**
 * A block's "Used on" (spec 04, section 3.6): how many categories and products select it in any store view, with
 * the first ten names. Read for the whole page of rows at once.
 */
class UsedOn extends Column
{
    public function __construct(
        ContextInterface $context,
        UiComponentFactory $uiComponentFactory,
        private readonly BlockUsage $usage,
        array $components = [],
        array $data = []
    ) {
        parent::__construct($context, $uiComponentFactory, $components, $data);
    }

    public function prepareDataSource(array $dataSource)
    {
        $items = $dataSource['data']['items'] ?? [];
        $usage = $this->usage->of(array_map(static fn (array $item): int => (int) $item['block_id'], $items));
        $name = (string) $this->getData('name');
        foreach ($items as $index => $item) {
            $dataSource['data']['items'][$index][$name] = BlockUsage::describe($usage[(int) $item['block_id']] ?? null);
        }
        return $dataSource;
    }
}
