<?php
declare(strict_types=1);

namespace Shubo\Content\Exception;

use Magento\Framework\Exception\LocalizedException;

/**
 * The acting admin lacks the permission (HTTP 403). Not Magento's AuthorizationException, which the web API turns
 * into 401, the answer that ends the editor session.
 */
class NotAllowedException extends LocalizedException
{
}
