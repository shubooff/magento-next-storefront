<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model\Resolver;

use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Exception\GraphQlInputException;
use Magento\Framework\GraphQl\Query\ResolverInterface;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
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
        private readonly OrderPayment $payment
    ) {
    }

    /**
     * @param array<string, mixed>|null $value
     * @param array<string, mixed>|null $args
     * @return array{status: string, order_number: string|null, client_secret: string|null}
     */
    public function resolve(Field $field, $context, ResolveInfo $info, ?array $value = null, ?array $args = null): array
    {
        $cartId = is_string($args['cart_id'] ?? null) ? trim($args['cart_id']) : '';
        if ($cartId === '') {
            throw new GraphQlInputException(__('Required parameter "cart_id" is missing'));
        }
        $storeId = (int) $context->getExtensionAttributes()->getStore()->getId();
        $customer = $context->getExtensionAttributes()->getIsCustomer() ? (int) $context->getUserId() : null;
        return $this->payment->read($this->orders->find($cartId, $storeId, $customer ?: null));
    }
}
