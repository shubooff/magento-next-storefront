<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Test\Integration;

use Magento\Framework\App\ResourceConnection;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\StripeCompanion\Model\CanceledOrder;
use Shubo\StripeCompanion\Model\CancellationStore;

/**
 * Which orders the cron job looks at, against Magento's own tables.
 *
 * @magentoDbIsolation enabled
 */
class CancellationStoreTest extends TestCase
{
    private ResourceConnection $resource;
    private CancellationStore $store;
    private int $now;

    protected function setUp(): void
    {
        $this->resource = Bootstrap::getObjectManager()->get(ResourceConnection::class);
        $this->store = Bootstrap::getObjectManager()->create(CancellationStore::class);
        $this->now = time();
    }

    private function order(string $number, string $state, string $method = 'stripe_payments', int $age = 60): int
    {
        $connection = $this->resource->getConnection();
        $connection->insert($this->resource->getTableName('sales_order'), [
            'increment_id' => $number,
            'state' => $state,
            'status' => $state,
            'store_id' => 1,
            'updated_at' => gmdate('Y-m-d H:i:s', $this->now - $age),
        ]);
        $id = (int) $connection->lastInsertId();
        $connection->insert($this->resource->getTableName('sales_order_payment'), ['parent_id' => $id, 'method' => $method]);
        return $id;
    }

    /**
     * @return list<string>
     */
    private function due(int $later = 0): array
    {
        return array_values(array_filter(
            array_map(static fn (CanceledOrder $order): string => $order->number, $this->store->due($this->now + $later, 500)),
            static fn (string $number): bool => str_starts_with($number, 'shubo-it-')
        ));
    }

    public function testCanceledStripeOrdersAreDueHoweverOld(): void
    {
        $id = $this->order('shubo-it-canceled', 'canceled');
        $this->order('shubo-it-waiting', 'pending_payment');
        $this->order('shubo-it-paid', 'processing');
        $this->order('shubo-it-bank', 'canceled', 'banktransfer');
        $this->order('shubo-it-old', 'canceled', age: 400 * 86400);
        $this->assertSame(['shubo-it-canceled', 'shubo-it-old'], $this->due());
        $this->assertTrue($this->store->isStillCanceled($id));
    }

    public function testAClosedOrderIsNotLookedAtAgain(): void
    {
        $id = $this->order('shubo-it-closed', 'canceled');
        $this->store->close($id, 'canceled');
        $this->assertSame([], $this->due(86400));
    }

    public function testAFailedOneComesBackWhenItsTimeHasCome(): void
    {
        $id = $this->order('shubo-it-retry', 'canceled');
        $this->store->retryAt($id, 1, $this->now + 60);
        $this->assertSame([], $this->due());
        $this->assertSame(['shubo-it-retry'], $this->due(60));
        $this->store->close($id, 'paid');
        $this->assertSame([], $this->due(60));
    }
}
