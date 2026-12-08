<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Source;

use Magento\Framework\Data\OptionSourceInterface;
use Shubo\Content\Model\ContentStatus;

/** The content statuses for the lists' column and filter (spec 04, section 3.6). */
class ContentStatusOptions implements OptionSourceInterface
{
    public function toOptionArray(): array
    {
        $options = [];
        foreach (ContentStatus::labels() as $value => $label) {
            $options[] = ['value' => $value, 'label' => $label];
        }
        return $options;
    }
}
