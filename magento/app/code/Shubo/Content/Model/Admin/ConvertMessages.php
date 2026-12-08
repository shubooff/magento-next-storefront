<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Admin;

use Magento\Framework\Message\ManagerInterface;
use Shubo\Content\Model\ConvertResult;

/** The admin messages for Convert to visual (spec 04, section 3.6): what was made, and the list of what was not. */
final class ConvertMessages
{
    public static function converted(ManagerInterface $messages, ConvertResult $result): void
    {
        $messages->addSuccessMessage(__(
            '"%1" is now an unpublished draft of %2 block(s). Check it in the visual editor and publish it; the shop shows it once it is published.',
            $result->title,
            $result->blocks
        ));
        if ($result->notCarriedOver !== []) {
            $messages->addNoticeMessage(__(
                'Not carried over from "%1" (rebuild these with blocks): %2.',
                $result->title,
                implode('; ', $result->notCarriedOver)
            ));
        }
    }
}
