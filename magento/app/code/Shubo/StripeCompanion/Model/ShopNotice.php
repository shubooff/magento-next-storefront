<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

use Magento\Framework\Notification\NotifierInterface;
use Psr\Log\LoggerInterface;

/**
 * One line in Magento's log and one message in the admin's inbox (the bell), D-237. The log line goes first and names no
 * payment.
 */
class ShopNotice implements ShopNoticeInterface
{
    public function __construct(
        private readonly NotifierInterface $inbox,
        private readonly LoggerInterface $logger
    ) {
    }

    public function paymentGone(CartWithoutOrder $cart): void
    {
        $this->logger->warning(
            'Shubo_StripeCompanion: a known card payment no longer exists at Stripe; the shop\'s Stripe keys were changed',
            ['cart' => $cart->id, 'order_number' => $cart->orderNumber]
        );
        $this->tell(
            'A card payment is no longer found at Stripe',
            sprintf(
                'It was made with other Stripe keys, or in another mode. Look for the payment of order number %s in the Stripe account used before.',
                $cart->orderNumber
            )
        );
    }

    public function searchKeepsFailing(CartWithoutOrder $cart): void
    {
        $this->logger->error(
            'Shubo_StripeCompanion: Stripe\'s search keeps failing; payments without an order cannot be looked for completely',
            ['cart' => $cart->id]
        );
        $this->tell(
            'Stripe\'s search does not answer',
            'Payments without an order cannot be looked for completely. Look in Stripe for payments whose order is missing here, and ask Stripe\'s support why the search fails.'
        );
    }

    private function tell(string $title, string $text): void
    {
        try {
            $this->inbox->addMajor($title, $text);
        } catch (\Throwable $error) {
            $this->logger->error('Shubo_StripeCompanion: a message could not be put into the admin\'s inbox', ['error' => $error::class]);
        }
    }
}
