<?php
declare(strict_types=1);

namespace Shubo\Content\Exception;

use Magento\Framework\Exception\LocalizedException;

/**
 * A draft write or publish sent a lock version that is no longer current (HTTP 409). Carries the current one, so
 * the editor can offer "overwrite" without another read.
 */
class StaleLockException extends LocalizedException
{
    public function __construct(public readonly int $currentLockVersion)
    {
        parent::__construct(__('The document was changed by another save. Load it again or overwrite it.'));
    }
}
