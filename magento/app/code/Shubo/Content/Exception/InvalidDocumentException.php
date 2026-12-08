<?php
declare(strict_types=1);

namespace Shubo\Content\Exception;

use Magento\Framework\Exception\LocalizedException;

/** A block tree that is not valid JSON, has the wrong shape or is too large (HTTP 400). */
class InvalidDocumentException extends LocalizedException
{
}
