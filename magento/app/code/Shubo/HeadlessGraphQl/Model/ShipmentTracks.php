<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Model;

use Magento\Framework\App\ResourceConnection;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\GraphQl\Exception\GraphQlNoSuchEntityException;
use Magento\Shipping\Helper\Data as ShippingHelper;
use Magento\Store\Model\StoreManagerInterface;

/**
 * The shipments behind the hash of Magento's tracking links, `/shipping/tracking/popup?hash=…` (spec 06 section 4,
 * spec 08 section 5): what core's `Magento\Shipping\Model\Info` reads for its Luma popup. Read-only.
 *
 * Core's helper builds and reads the hash: `order_id`, `ship_id` or `track_id`, the entity's ID, and the order's protect
 * code (32 characters), which is the proof. It answers every shipment of an order, one shipment, or one track; stock's
 * shipment e-mail links a track. Differences from core: the code is compared in constant time, an order without one is
 * never answered, the order must belong to the request's website, and no carrier is asked for the parcel's progress.
 * Every refusal is the same `graphql-no-such-entity` error, so an answer does not tell what exists: a hash that cannot
 * be read, a wrong code, an entity that is gone, and an order with no shipment.
 */
class ShipmentTracks
{
    /** The longest hash accepted: Magento's are about 60 characters. */
    public const MAX_HASH_LENGTH = 255;

    public function __construct(
        private readonly ShippingHelper $shipping,
        private readonly ResourceConnection $resource,
        private readonly StoreManagerInterface $storeManager
    ) {
    }

    /**
     * @return non-empty-list<list<array{title: string, carrier: string, number: string|null}>> each shipment's tracks
     * @throws GraphQlNoSuchEntityException when the hash is not a valid link of this website
     */
    public function find(string $hash, int $websiteId): array
    {
        // The alphabet of Magento's URL encoder; its decoder skips any other character.
        if (strlen($hash) > self::MAX_HASH_LENGTH || preg_match('/\A[A-Za-z0-9_-]+~{0,2}\z/', $hash) !== 1) {
            throw self::invalid();
        }
        $link = $this->shipping->decodeTrackingHash($hash);
        $id = (int) ($link['id'] ?? 0);
        $code = (string) ($link['hash'] ?? '');
        if ($id < 1 || $code === '') {
            throw self::invalid();
        }
        $trackId = $link['key'] === 'track_id' ? $id : null;
        $shipmentId = match ($link['key']) {
            'ship_id' => $id,
            'track_id' => $this->id('sales_shipment_track', 'parent_id', $id),
            default => null,
        };
        $orderId = $link['key'] === 'order_id' ? $id : $this->id('sales_shipment', 'order_id', (int) $shipmentId);
        $this->authorise($orderId, $code, $websiteId);

        $shipments = $this->shipments($orderId, $shipmentId, $trackId);
        if ($shipments === []) {
            throw self::invalid();
        }
        return $shipments;
    }

    private function id(string $table, string $column, int $id): int
    {
        $connection = $this->resource->getConnection();
        return (int) $connection->fetchOne(
            $connection->select()->from($this->resource->getTableName($table), [$column])->where('entity_id = ?', $id)
        );
    }

    private function authorise(int $orderId, string $code, int $websiteId): void
    {
        $connection = $this->resource->getConnection();
        $order = $connection->fetchRow(
            $connection->select()
                ->from($this->resource->getTableName('sales_order'), ['protect_code', 'store_id'])
                ->where('entity_id = ?', $orderId)
        );
        $stored = is_array($order) ? (string) $order['protect_code'] : '';
        if ($stored === '' || !hash_equals($stored, $code)) {
            throw self::invalid();
        }
        try {
            // An order whose store was deleted has none: `getStore(null)` would be the request's own.
            $website = (int) $this->storeManager->getStore((int) $order['store_id'])->getWebsiteId();
        } catch (NoSuchEntityException) {
            throw self::invalid();
        }
        if ($website !== $websiteId) {
            throw self::invalid();
        }
    }

    /**
     * The order's shipments in the order they were made (or the one asked for), each with its tracks (or the one asked for).
     *
     * @return list<list<array{title: string, carrier: string, number: string|null}>>
     */
    private function shipments(int $orderId, ?int $shipmentId, ?int $trackId): array
    {
        $connection = $this->resource->getConnection();
        $join = 't.parent_id = s.entity_id' . ($trackId === null ? '' : $connection->quoteInto(' AND t.entity_id = ?', $trackId));
        $select = $connection->select()
            ->from(['s' => $this->resource->getTableName('sales_shipment')], ['shipment_id' => 'entity_id'])
            ->joinLeft(
                ['t' => $this->resource->getTableName('sales_shipment_track')],
                $join,
                ['track_id' => 'entity_id', 'title', 'carrier_code', 'track_number']
            )
            ->where('s.order_id = ?', $orderId)
            ->order(['s.entity_id ASC', 't.entity_id ASC']);
        if ($shipmentId !== null) {
            $select->where('s.entity_id = ?', $shipmentId);
        }
        $shipments = [];
        foreach ($connection->fetchAll($select) as $row) {
            $key = (int) $row['shipment_id'];
            $shipments[$key] ??= [];
            if ($row['track_id'] !== null) {
                $number = trim((string) $row['track_number']);
                $shipments[$key][] = [
                    'title' => (string) $row['title'],
                    'carrier' => (string) $row['carrier_code'],
                    'number' => $number === '' ? null : $number,
                ];
            }
        }
        return array_values($shipments);
    }

    private static function invalid(): GraphQlNoSuchEntityException
    {
        return new GraphQlNoSuchEntityException(__('This tracking link is not valid.'));
    }
}
