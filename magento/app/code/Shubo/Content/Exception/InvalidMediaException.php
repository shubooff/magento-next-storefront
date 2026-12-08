<?php
declare(strict_types=1);

namespace Shubo\Content\Exception;

use Magento\Framework\Exception\LocalizedException;

/** An upload that is not an accepted image; the message says why and is shown to the editor. */
class InvalidMediaException extends LocalizedException
{
}
