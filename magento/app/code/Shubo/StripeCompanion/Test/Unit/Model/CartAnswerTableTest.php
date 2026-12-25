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
     * What the module has rows of and what the search finds, each a payment's status and its age in seconds (of one that
     * is gone, since the first look that found it so); false: the
     * search fails; then the job's failed looks, and the answer for an open and for a closed cart.
     *
     * @return array<string, array{list<array{string, int}>, list<array{string, int}>|false, int, string, string}>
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
            '8: a payment gone for more than seven days, the search keeps failing' => [[['gone', 8 * self::DAY]], false, 3, 'NO_PAYMENT', 'UNKNOWN'],
            '7: gone for more than seven days' => [[['gone', 8 * self::DAY]], [], 0, 'NO_PAYMENT', 'NOTHING_TAKEN'],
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
    public function testTheAnswer(array $rows, array|false $search, int $failedSearches, string $open, string $closed): void
    {
        foreach ([[true, $open], [false, $closed]] as [$isOpen, $status]) {
            $answer = $this->answer($rows, $search, $failedSearches, $isOpen);
            $this->assertSame($status, $answer, $isOpen ? 'an open cart' : 'a closed cart');
        }
    }

    /**
     * The property behind the table, over every combination of up to three rows, what the search says, the failed looks
     * and an open or closed cart: nobody may pay again, or hears that nothing was taken, while a payment cannot be read, is in work, may have
     * been charged under other keys, or was charged in the last 7 days; and without the search only by the three failed looks.
     */
    public function testNoCombinationLetsAShopperPayTwice(): void
    {
        $safe = [['requires_payment_method', 1000], ['canceled', 1000], ['refunded', 1000], ['succeeded', 8 * self::DAY], ['gone', 8 * self::DAY]];
        $unsafe = [['timeout', 1000], ['processing', 60], ['succeeded', 1000], ['requires_capture', 7 * self::DAY], ['gone', 1000]];
        $kinds = [...$safe, ...$unsafe];
        $combinations = [[]];
        foreach ($kinds as $i => $one) {
            $combinations[] = [$one];
            foreach (array_slice($kinds, $i) as $j => $two) {
                $combinations[] = [$one, $two];
                foreach (array_slice($kinds, $i + $j) as $three) {
                    $combinations[] = [$one, $two, $three];
                }
            }
        }
        $searches = [false, []];
        foreach ($kinds as $kind) {
            if (!in_array($kind[0], ['timeout', 'gone'], true)) {
                $searches[] = [$kind];
            }
        }
        $free = $checked = 0;
        foreach ($combinations as $rows) {
            // One look finds all the rows that are gone, so they share its time.
            $goneAges = array_unique(array_column(array_filter($rows, static fn (array $row): bool => $row[0] === 'gone'), 1));
            if (count($goneAges) > 1) {
                continue;
            }
            foreach ($searches as $search) {
                foreach ([0, 2, 3, 9] as $failed) {
                    foreach ([true, false] as $open) {
                        $checked++;
                        $answer = $this->answer($rows, $search, $failed, $open);
                        if (!in_array($answer, ['NO_PAYMENT', 'NOTHING_TAKEN'], true)) {
                            continue;
                        }
                        $free++;
                        $case = json_encode([$rows, $search, $failed, $open], JSON_THROW_ON_ERROR);
                        foreach ([...$rows, ...($search ?: [])] as $payment) {
                            $this->assertContains($payment, $safe, $case);
                        }
                        $this->assertTrue($search !== false || ($open && $failed >= 3 && $rows !== []), $case);
                    }
                }
            }
        }
        // Both happen, or the property would hold by saying nothing.
        $this->assertGreaterThan(1000, $free);
        $this->assertGreaterThan(10 * 1000, $checked);
    }

    /**
     * @param list<array{string, int}> $rows
     * @param list<array{string, int}>|false $search
     */
    private function answer(array $rows, array|false $search, int $failedSearches, bool $open): string
    {
        $cart = new CartWithoutOrder(
            12,
            '000000042',
            1,
            openedAt: self::NOW - 9 * self::DAY,
            touchedAt: self::NOW - 1000,
            open: $open,
            failedSearches: $failedSearches
        );
        $gone = array_column(array_filter($rows, static fn (array $row): bool => $row[0] === 'gone'), 1);
        $carts = $this->createStub(LostPaymentStoreInterface::class);
        $carts->method('find')->willReturn($cart);
        $carts->method('hasOrder')->willReturn(false);
        $carts->method('goneSince')->willReturnCallback(
            static fn (CartWithoutOrder $cart, string $key): ?int => $key === '' ? null : self::NOW - $gone[0]
        );
        $stripe = $this->stripe(self::payments($rows, 'pi_row'), $search === false ? null : self::payments($search, 'pi_found'));
        return (new OrderPayment($stripe, new NullLogger(), $carts, $stripe))->readWithoutOrder(12, self::NOW)['status'];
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
                'id' => "$name$n", 'status' => $status === 'refunded' ? 'succeeded' : $status, 'amount' => 100, 'currency' => 'usd', 'created' => self::NOW - $age,
                'livemode' => false, 'latest_charge' => $status === 'refunded' ? (object) ['refunded' => true, 'created' => self::NOW - $age] : null, 'metadata' => ['Quote ID' => '12'],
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
        $connection->method('fetchCol')->willReturn(array_keys($rows));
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
