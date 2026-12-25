<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Test\Unit\Model;

use Magento\Framework\App\ResourceConnection;
use Magento\Framework\DB\Adapter\AdapterInterface;
use Magento\Framework\DB\Select;
use Magento\Framework\Module\Manager;
use Magento\Framework\ObjectManagerInterface;
use Magento\Store\Model\App\Emulation;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Shubo\StripeCompanion\Model\CartWithoutOrder;
use Shubo\StripeCompanion\Model\LostPaymentStoreInterface;
use Shubo\StripeCompanion\Model\OrderPayment;
use Shubo\StripeCompanion\Model\StripePayments;

/**
 * The table of spec 06 section 5.4, "What a cart without an order is answered", row by row: from what Stripe says to what
 * the storefront reads. Only NO_PAYMENT lets a shopper pay again.
 */
class CartAnswerTableTest extends TestCase
{
    private const NOW = 1_800_000_000;
    private const DAY = 86400;

    /**
     * What the module has rows of and what the search finds, each a payment's status and its age in seconds; false: the
     * search fails; then the job's failed looks, the answer for an open and for a closed cart, and the seconds since
     * the cart was touched, 1000 unless given.
     *
     * @return array<string, array{list<array{string, int}>, list<array{string, int}>|false, int, string, string, 5?: int}>
     */
    public static function table(): array
    {
        $unpaid = ['requires_payment_method', 1000];
        $old = ['succeeded', 8 * self::DAY];
        return [
            '1: one cannot be read' => [[$unpaid, ['timeout', 1000]], [], 9, 'UNKNOWN', 'UNKNOWN'],
            '1: one cannot be read, the search fails' => [[$unpaid, ['timeout', 1000]], false, 9, 'UNKNOWN', 'UNKNOWN'],
            '3: one is in work' => [[$unpaid, ['processing', 60]], [], 9, 'UNKNOWN', 'UNKNOWN'],
            '3: one is in work, the search fails' => [[$unpaid, ['processing', 60]], false, 9, 'UNKNOWN', 'UNKNOWN'],
            '3: one is in work beside an old charge' => [[$old, ['processing', 60]], [], 9, 'UNKNOWN', 'UNKNOWN'],
            '2: taken' => [[['succeeded', 1000]], [], 0, 'TAKEN_WITHOUT_ORDER', 'TAKEN_WITHOUT_ORDER'],
            '2: one is taken beside one in work' => [[['succeeded', 1000], ['processing', 60]], [], 0, 'TAKEN_WITHOUT_ORDER', 'TAKEN_WITHOUT_ORDER'],
            '2: held, the search fails' => [[['requires_capture', 1000]], false, 9, 'HELD_WITHOUT_ORDER', 'HELD_WITHOUT_ORDER'],
            '4: the search finds a charge' => [[$unpaid], [['succeeded', 1000]], 0, 'TAKEN_WITHOUT_ORDER', 'TAKEN_WITHOUT_ORDER'],
            '4: the search finds a newer charge than an old one' => [[$old], [['succeeded', 1000]], 0, 'TAKEN_WITHOUT_ORDER', 'TAKEN_WITHOUT_ORDER'],
            '4: a charge beside a payment that is gone' => [[['gone', 1000]], [['succeeded', 1000]], 0, 'TAKEN_WITHOUT_ORDER', 'TAKEN_WITHOUT_ORDER'],
            '5: the search finds one in work' => [[$unpaid], [['processing', 60]], 9, 'UNKNOWN', 'UNKNOWN'],
            '5: the search finds one in work, no row' => [[], [['processing', 60]], 9, 'UNKNOWN', 'UNKNOWN'],
            '6: gone' => [[['gone', 1000]], [], 9, 'UNKNOWN', 'UNKNOWN'],
            '6: gone, beside an unpaid one' => [[$unpaid, ['gone', 1000]], [], 9, 'UNKNOWN', 'UNKNOWN'],
            '6: gone, beside an old charge' => [[$old, ['gone', 1000]], [], 9, 'UNKNOWN', 'UNKNOWN'],
            '7: unpaid' => [[$unpaid], [], 0, 'NO_PAYMENT', 'NOTHING_TAKEN'],
            '7: no row' => [[], [], 0, 'NO_PAYMENT', 'NOTHING_TAKEN'],
            '7: charged more than seven days ago' => [[$old], [], 0, 'NO_PAYMENT', 'NOTHING_TAKEN'],
            '8: unpaid, the search keeps failing' => [[$unpaid], false, 3, 'NO_PAYMENT', 'UNKNOWN'],
            '8: an old charge, the search keeps failing' => [[$old], false, 3, 'NO_PAYMENT', 'UNKNOWN'],
            '8: a payment gone for more than seven days, the search keeps failing' => [[['gone', 8 * self::DAY]], false, 3, 'NO_PAYMENT', 'UNKNOWN', 8 * self::DAY],
            '6: gone, made long ago, its cart touched since' => [[['gone', 8 * self::DAY]], [], 0, 'UNKNOWN', 'UNKNOWN', self::DAY],
            '7: gone for more than seven days' => [[['gone', 8 * self::DAY]], [], 0, 'NO_PAYMENT', 'NOTHING_TAKEN', 8 * self::DAY],
            '9: unpaid, the search fails for now' => [[$unpaid], false, 2, 'UNKNOWN', 'UNKNOWN'],
            '10: no row, the search keeps failing' => [[], false, 9, 'UNKNOWN', 'UNKNOWN'],
            '10: gone, the search keeps failing' => [[$unpaid, ['gone', 1000]], false, 9, 'UNKNOWN', 'UNKNOWN'],
        ];
    }

    /**
     * @param list<array{string, int}> $rows
     * @param list<array{string, int}>|false $search
     */
    #[DataProvider('table')]
    public function testTheAnswer(array $rows, array|false $search, int $failedSearches, string $open, string $closed, int $touched = 1000): void
    {
        foreach ([[true, $open], [false, $closed]] as [$isOpen, $status]) {
            $cart = new CartWithoutOrder(
                12,
                '000000042',
                1,
                openedAt: self::NOW - 9 * self::DAY,
                touchedAt: self::NOW - $touched,
                open: $isOpen,
                failedSearches: $failedSearches
            );
            $carts = $this->createStub(LostPaymentStoreInterface::class);
            $carts->method('find')->willReturn($cart);
            $carts->method('hasOrder')->willReturn(false);
            $stripe = $this->stripe(self::payments($rows, 'pi_row'), $search === false ? null : self::payments($search, 'pi_found'));
            $answer = (new OrderPayment($stripe, new NullLogger(), $carts, $stripe))->readWithoutOrder(12, self::NOW);
            $this->assertSame($status, $answer['status'], $isOpen ? 'an open cart' : 'a closed cart');
        }
    }

    /**
     * @param list<array{string, int}> $payments
     * @return array<string, object>
     */
    private static function payments(array $payments, string $name): array
    {
        $made = [];
        foreach ($payments as $n => [$status, $age]) {
            $made["$name$n"] = (object) [
                'id' => "$name$n", 'status' => $status, 'amount' => 100, 'currency' => 'usd', 'created' => self::NOW - $age,
                'livemode' => false, 'latest_charge' => null, 'metadata' => ['Quote ID' => '12'],
            ];
        }
        return $made;
    }

    /**
     * @param array<string, object> $rows
     * @param array<string, object>|null $search null: it fails
     */
    private function stripe(array $rows, ?array $search): StripePayments
    {
        $intents = new class ($rows, $search) {
            /**
             * @param array<string, object> $rows
             * @param array<string, object>|null $search
             */
            public function __construct(private array $rows, private ?array $search)
            {
            }

            /** @param array<string, mixed> $options */
            public function retrieve(string $id, array $options): object
            {
                return match ($this->rows[$id]->status) {
                    'timeout' => throw new \RuntimeException('timed out'),
                    'gone' => throw new class ('No such payment_intent') extends \RuntimeException {
                        public function getStripeCode(): string
                        {
                            return 'resource_missing';
                        }
                    },
                    default => $this->rows[$id],
                };
            }

            /** @param array<string, mixed> $options */
            public function search(array $options): object
            {
                return $this->search === null
                    ? throw new \RuntimeException('search is down')
                    : (object) ['data' => array_values($this->search)];
            }
        };
        $config = new class ($intents) {
            public function __construct(private object $intents)
            {
            }

            public function getStripeClient(): object
            {
                return (object) ['paymentIntents' => $this->intents];
            }
        };
        $select = $this->createStub(Select::class);
        $select->method('from')->willReturnSelf();
        $select->method('where')->willReturnSelf();
        $connection = $this->createStub(AdapterInterface::class);
        $connection->method('select')->willReturn($select);
        $connection->method('fetchPairs')->willReturn(
            array_map(static fn (object $one): string => gmdate('Y-m-d H:i:s', $one->created), $rows)
        );
        $resource = $this->createStub(ResourceConnection::class);
        $resource->method('getConnection')->willReturn($connection);
        $resource->method('getTableName')->willReturnArgument(0);
        $om = $this->createStub(ObjectManagerInterface::class);
        $om->method('create')->willReturn($config);
        $modules = $this->createStub(Manager::class);
        $modules->method('isEnabled')->willReturn(true);
        return new StripePayments($om, $modules, $resource, $this->createStub(Emulation::class));
    }
}
