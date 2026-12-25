<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Integration;

use Laminas\Http\Headers;
use Magento\Framework\App\Request\Http;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\GraphQl\Schema\Type\TypeRegistry;
use Magento\Framework\ObjectManagerInterface;
use Magento\Framework\Url\EncoderInterface;
use Magento\GraphQl\Controller\GraphQl;
use Magento\Sales\Model\Order;
use Magento\Sales\Model\Order\Shipment;
use Magento\Sales\Model\Order\Shipment\Track;
use Magento\Shipping\Helper\Data as ShippingHelper;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;

/**
 * `shipmentTrackingByHash` through Magento's GraphQL controller (P6-11), with the links core's own helper builds for an
 * order, a shipment and a track. The rows are written as they are stored; an order placed and shipped by Magento, and
 * the link in its e-mail, are the browser tests'.
 *
 * @magentoAppArea graphql
 * @magentoDbIsolation enabled
 */
class ShipmentTrackingByHashTest extends TestCase
{
    private ObjectManagerInterface $om;

    protected function setUp(): void
    {
        $this->om = Bootstrap::getObjectManager();
    }

    /**
     * @param array<string, mixed> $row
     */
    private function insert(string $table, array $row): int
    {
        $resource = $this->om->get(ResourceConnection::class);
        $resource->getConnection()->insert($resource->getTableName($table), $row);
        return (int) $resource->getConnection()->lastInsertId();
    }

    private function order(?string $code, ?int $storeId = 1): int
    {
        return $this->insert('sales_order', [
            'store_id' => $storeId,
            'protect_code' => $code,
            'increment_id' => 'shubo-it-' . bin2hex(random_bytes(6)),
        ]);
    }

    private function shipment(int $orderId): int
    {
        return $this->insert('sales_shipment', [
            'order_id' => $orderId,
            'store_id' => 1,
            'increment_id' => 'shubo-it-' . bin2hex(random_bytes(6)),
        ]);
    }

    private function track(int $orderId, int $shipmentId, string $title, ?string $number): int
    {
        return $this->insert('sales_shipment_track', [
            'parent_id' => $shipmentId,
            'order_id' => $orderId,
            'title' => $title,
            'carrier_code' => 'custom',
            'track_number' => $number,
        ]);
    }

    /** The hash of the link core builds for the order, or for its shipment or track. */
    private function hash(int $orderId, string $code, ?int $shipmentId = null, ?int $trackId = null): string
    {
        $model = $this->om->create(Order::class)->setId($orderId)->setProtectCode($code)->setStoreId(1);
        if ($shipmentId !== null) {
            $model = $this->om->create(Shipment::class)->setOrder($model)->setId($shipmentId)->setStoreId(1);
        }
        if ($trackId !== null) {
            $model = $this->om->create(Track::class)->setShipment($model)->setId($trackId)->setStoreId(1);
        }
        $url = $this->om->get(ShippingHelper::class)->getTrackingPopupUrlBySalesModel($model);
        parse_str((string) parse_url($url, PHP_URL_QUERY), $query);
        $this->assertStringContainsString('shipping/tracking/popup', $url);
        return (string) $query['hash'];
    }

    /**
     * @return array{data?: array<string, mixed>|null, errors?: list<array<string, mixed>>}
     */
    private function ask(string $hash): array
    {
        $this->om->get(TypeRegistry::class)->_resetState();
        $request = $this->om->create(Http::class);
        $request->setPathInfo('/graphql');
        $request->setMethod('POST');
        $request->setContent(json_encode([
            'query' => 'query Tracking($hash: String!) { shipmentTrackingByHash(hash: $hash)'
                . ' { shipments { tracking { title carrier number } } } }',
            'variables' => ['hash' => $hash],
        ], JSON_THROW_ON_ERROR));
        $request->setHeaders($this->om->create(Headers::class)->addHeaders(['Content-Type' => 'application/json']));
        $response = $this->om->create(GraphQl::class)->dispatch($request);
        return json_decode((string) $response->getContent(), true, flags: JSON_THROW_ON_ERROR);
    }

    /**
     * @param list<list<array{string, string|null}>> $expected each shipment's tracks, title and number
     */
    private function assertShipments(array $expected, string $hash): void
    {
        $output = $this->ask($hash);
        $shipments = array_map(
            static fn (array $tracks): array => ['tracking' => array_map(
                static fn (array $track): array => ['title' => $track[0], 'carrier' => 'custom', 'number' => $track[1]],
                $tracks
            )],
            $expected
        );
        $this->assertSame($shipments, $output['data']['shipmentTrackingByHash']['shipments'] ?? null, json_encode($output));
    }

    private function assertRefused(string $hash, string $case): void
    {
        $output = $this->ask($hash);
        $this->assertNull($output['data']['shipmentTrackingByHash'] ?? null, $case);
        $this->assertCount(1, $output['errors'] ?? [], $case . ': ' . json_encode($output));
        $this->assertSame('This tracking link is not valid.', $output['errors'][0]['message'], $case);
        $this->assertSame('graphql-no-such-entity', $output['errors'][0]['extensions']['category'] ?? null, $case);
    }

    public function testEachKindOfLinkAnswersItsShipments(): void
    {
        $code = bin2hex(random_bytes(16));
        $order = $this->order($code);
        $first = $this->shipment($order);
        $this->track($order, $first, 'Carrier A', '1Z999AA10123456784');
        $second = $this->track($order, $first, 'Carrier B', ' ');
        $without = $this->shipment($order);

        $tracks = [['Carrier A', '1Z999AA10123456784'], ['Carrier B', null]];
        $this->assertShipments([$tracks, []], $this->hash($order, $code));
        $this->assertShipments([$tracks], $this->hash($order, $code, $first));
        $this->assertShipments([[]], $this->hash($order, $code, $without));
        $this->assertShipments([[['Carrier B', null]]], $this->hash($order, $code, $first, $second));
    }

    public function testEveryOtherHashGetsTheSameRefusal(): void
    {
        $code = bin2hex(random_bytes(16));
        $order = $this->order($code);
        $shipment = $this->shipment($order);
        $track = $this->track($order, $shipment, 'Carrier A', '1');
        $other = str_repeat('0', 32);
        $encoder = $this->om->get(EncoderInterface::class);

        $this->assertRefused($this->hash($order, $other), 'an order, a wrong code');
        $this->assertRefused($this->hash($order, $other, $shipment), 'a shipment, a wrong code');
        $this->assertRefused($this->hash($order, $other, $shipment, $track), 'a track, a wrong code');
        $this->assertRefused($this->hash($order, $code, $shipment + 1000), 'a shipment that is gone');
        $this->assertRefused($this->hash($order, $code, $shipment, $track + 1000), 'a track that is gone');
        $this->assertRefused($encoder->encode("customer_id:$order:$code"), 'a key core does not know');
        $this->assertRefused($encoder->encode("ship_id:$shipment:"), 'no code');
        $this->assertRefused('not a hash', 'not a hash');

        $this->assertRefused($this->hash($this->order($code), $code), 'an order with no shipment');
        $bare = $this->order(null);
        $this->shipment($bare);
        $this->assertRefused($encoder->encode("order_id:$bare:$other"), 'an order without a protect code');
        $admin = $this->order($code, 0);
        $this->shipment($admin);
        $this->assertRefused($this->hash($admin, $code), "another website's order");
    }
}
