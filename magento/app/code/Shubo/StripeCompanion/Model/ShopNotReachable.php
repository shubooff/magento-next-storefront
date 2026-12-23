<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * No e-mail can reach the shop: the store has no sales contact address of its own, or Magento's e-mails are turned off.
 * The log names an error by its class alone, so this one says what to look at.
 */
final class ShopNotReachable extends \RuntimeException
{
}
