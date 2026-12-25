<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

use Magento\Framework\App\Area;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\Module\Manager;
use Magento\Framework\ObjectManagerInterface;
use Magento\Store\Model\App\Emulation;

/**
 * Stripe through its own Magento module's client, so the keys, the mode and the API version are the module's. The
 * module's classes are named by strings and made by the object manager: this module compiles and runs without it.
 */
class StripePayments implements PaymentsInterface, LostPaymentsInterface
{
    public const MODULE = 'StripeIntegration_Payments';
    private const CONFIG = 'StripeIntegration\Payments\Model\Config';
    private const INTENTS = 'stripe_payment_intents';
    /** What Stripe's module writes on a payment. */
    private const CART_KEY = 'Quote ID';
    private const ORDER_KEY = 'Order #';

    public function __construct(
        private readonly ObjectManagerInterface $objectManager,
        private readonly Manager $modules,
        private readonly ResourceConnection $resource,
        private readonly Emulation $emulation
    ) {
    }

    public function available(): bool
    {
        return $this->modules->isEnabled(self::MODULE);
    }

    public function ofOrder(string $orderNumber, int $storeId): array
    {
        $connection = $this->resource->getConnection();
        $ids = $connection->fetchCol(
            $connection->select()
                ->from($this->resource->getTableName(self::INTENTS), ['pi_id'])
                ->where('order_increment_id = ?', $orderNumber)
                ->order('created_at DESC')
        );
        if ($ids === []) {
            return [];
        }
        return $this->inStore($storeId, static fn (object $intents): array => array_map(
            static function (string $id) use ($intents): Payment {
                $intent = $intents->retrieve($id);
                return new Payment((string) $intent->id, (string) $intent->status, $intent->client_secret ?: null);
            },
            array_values(array_unique($ids))
        ));
    }

    public function cancel(Payment $payment, int $storeId): void
    {
        $this->inStore($storeId, static fn (object $intents) => $intents->cancel($payment->id));
    }

    /**
     * First the payments Stripe's module kept for the order number: money found there is the answer. Else also those
     * Stripe itself finds by the number, in case the module has lost its row. Another shop on the same Stripe account can
     * use the same numbers, so one that Stripe finds counts only when it names this cart, as the module writes on every
     * payment, and was made after the cart.
     */
    public function ofCart(CartWithoutOrder $cart, int $now): CartMoney
    {
        $connection = $this->resource->getConnection();
        $ids = $connection->fetchCol(
            $connection->select()
                ->from($this->resource->getTableName(self::INTENTS), ['pi_id'])
                ->where('order_increment_id = ?', $cart->orderNumber)
        );
        if ($cart->paymentId !== null) {
            $ids[] = $cart->paymentId;
        }
        $since = $now - LostPayment::BLOCK_SECONDS;
        return $this->inStore($cart->storeId, static function (object $intents) use ($cart, $ids, $since): CartMoney {
            $found = $gone = [];
            foreach (array_unique($ids) as $id) {
                try {
                    $found[$id] = $intents->retrieve($id, ['expand' => ['latest_charge']]);
                } catch (\Throwable $error) {
                    // Of other keys (the shop changed its account or mode): there is no such payment now.
                    if (!method_exists($error, 'getStripeCode') || $error->getStripeCode() !== 'resource_missing') {
                        throw $error;
                    }
                    $gone[] = $id;
                }
            }
            $recent = LostPayment::among(array_values($found), $since);
            $answered = false;
            $failure = null;
            if ($recent === null) {
                try {
                    $search = $intents->search([
                        'query' => sprintf("metadata['%s']:'%s'", self::ORDER_KEY, addcslashes($cart->orderNumber, "\\'")),
                        'limit' => 100,
                        'expand' => ['data.latest_charge'],
                    ]);
                    foreach ($search->data as $intent) {
                        $quote = (string) ($intent->metadata[self::CART_KEY] ?? '');
                        if ((int) $intent->created >= $cart->openedAt && $quote === (string) $cart->id) {
                            $found[$intent->id] ??= $intent;
                        }
                    }
                    $answered = true;
                } catch (\Throwable $error) {
                    $failure = $error;
                }
            }
            $all = array_values($found);
            $recent ??= LostPayment::among($all, $since);
            return new CartMoney(
                $recent ?? LostPayment::among($all),
                $recent === null && in_array('processing', array_column($all, 'status'), true),
                $gone,
                $ids !== [],
                $answered,
                $failure
            );
        });
    }

    /**
     * Runs a call with the payment intents service of the store's own Stripe account. The module's configuration is
     * made anew inside the store, because it reads the keys when it is made.
     *
     * @template T
     * @param callable(object): T $call
     * @return T
     */
    private function inStore(int $storeId, callable $call): mixed
    {
        $this->emulation->startEnvironmentEmulation($storeId, Area::AREA_FRONTEND, true);
        try {
            $client = $this->objectManager->create(self::CONFIG)->getStripeClient();
            if (!is_object($client)) {
                throw new \RuntimeException('Stripe has no keys for the store');
            }
            return $call($client->paymentIntents);
        } finally {
            $this->emulation->stopEnvironmentEmulation();
        }
    }
}
