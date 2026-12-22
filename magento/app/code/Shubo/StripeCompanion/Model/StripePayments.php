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
class StripePayments implements PaymentsInterface
{
    public const MODULE = 'StripeIntegration_Payments';
    private const CONFIG = 'StripeIntegration\Payments\Model\Config';
    private const INTENTS = 'stripe_payment_intents';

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
