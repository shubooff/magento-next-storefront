<?php
declare(strict_types=1);

namespace Shubo\Content\Ui\Component\Listing\Column;

use Magento\Framework\Stdlib\DateTime\TimezoneInterface;
use Magento\Framework\View\Element\UiComponent\ContextInterface;
use Magento\Framework\View\Element\UiComponentFactory;
use Magento\Ui\Component\Listing\Columns\Column;

/**
 * "Last published" and "Last edited" (spec 04, section 3.6): the time, in the admin's time zone, and who. The
 * column is named after its time column (`last_published_at`, `last_edited_at`), so it sorts by time; `by` in the
 * column's data names the column with the name (`last_published_by`, `last_edited_by`). Empty when there is no
 * publish or no draft.
 */
class LastChange extends Column
{
    public function __construct(
        ContextInterface $context,
        UiComponentFactory $uiComponentFactory,
        private readonly TimezoneInterface $timezone,
        array $components = [],
        array $data = []
    ) {
        parent::__construct($context, $uiComponentFactory, $components, $data);
    }

    public function prepareDataSource(array $dataSource)
    {
        $name = (string) $this->getData('name');
        $by = (string) $this->getData('config/by');
        foreach ($dataSource['data']['items'] ?? [] as $index => $item) {
            $at = $item[$name] ?? null;
            if ($at === null || $at === '') {
                $dataSource['data']['items'][$index][$name] = '';
                continue;
            }
            $text = $this->timezone->formatDateTime((string) $at, \IntlDateFormatter::MEDIUM, \IntlDateFormatter::SHORT);
            $who = trim((string) ($item[$by] ?? ''));
            $dataSource['data']['items'][$index][$name] = $who === '' ? $text : sprintf('%s · %s', $text, $who);
        }
        return $dataSource;
    }
}
