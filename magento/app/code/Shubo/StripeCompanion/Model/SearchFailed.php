<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * Stripe's search gave no answer about a cart, so a payment the module lost its row of would not be seen.
 */
class SearchFailed extends \RuntimeException
{
}
