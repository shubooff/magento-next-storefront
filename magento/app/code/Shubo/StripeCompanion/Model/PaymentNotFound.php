<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * Stripe's module keeps no payment for an order, so Stripe could not be asked about it.
 */
class PaymentNotFound extends \RuntimeException
{
}
