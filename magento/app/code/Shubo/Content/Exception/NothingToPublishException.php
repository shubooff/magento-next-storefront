<?php
declare(strict_types=1);

namespace Shubo\Content\Exception;

use Magento\Framework\Exception\LocalizedException;

/** Publish without unpublished changes (HTTP 400). */
class NothingToPublishException extends LocalizedException
{
    public function __construct()
    {
        parent::__construct(__('There are no unpublished changes.'));
    }
}
