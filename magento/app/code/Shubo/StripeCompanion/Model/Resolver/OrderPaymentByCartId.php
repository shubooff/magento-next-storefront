<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model\Resolver;

use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Exception\GraphQlInputException;
use Magento\Framework\GraphQl\Query\ResolverInterface;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
use Magento\Quote\Model\MaskedQuoteIdToQuoteIdInterface;
use Shubo\HeadlessGraphQl\Model\OrderByCart;
use Shubo\StripeCompanion\Model\OrderPayment;

/**
 * `orderPaymentByCartId(cart_id)` (spec 06 section 5.4): who may ask is `orderByCartId`'s rule, through the same
 * lookup: the signed-in customer for their own cart, or the holder of a guest cart's masked ID while the order is young.
 */
class OrderPaymentByCartId implements ResolverInterface
{
    public function __construct(
        private readonly OrderByCart $orders,
        private readonly OrderPayment $payment,
        private readonly MaskedQuoteIdToQuoteIdInterface $quoteIds
    ) {
    }

    /**
     * @param array<string, mixed>|null $value
     * @param array<string, mixed>|null $args
     * @return array<string, mixed>
     */
    public function resolve(Field $field, $context, ResolveInfo $info, ?array $value = null, ?array $args = null): array
    {
        $cartId = is_string($args['cart_id'] ?? null) ? trim($args['cart_id']) : '';
        if ($cartId === '') {
            throw new GraphQlInputException(__('Required parameter "cart_id" is missing'));
        }
        $storeId = (int) $context->getExtensionAttributes()->getStore()->getId();
        $customer = $context->getExtensionAttributes()->getIsCustomer() ? (int) $context->getUserId() : null;
        $order = $this->orders->find($cartId, $storeId, $customer ?: null);
        return $order === null
            // Whoever may ask for the order may ask for its payment.
            ? $this->payment->readWithoutOrder($this->quoteIds->execute($cartId))
            : $this->payment->read($order);
    }
}
