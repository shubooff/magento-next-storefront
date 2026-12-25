<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Test\Unit\Model;

use Magento\Framework\App\ResourceConnection;
use Magento\Framework\DB\Adapter\AdapterInterface;
use Magento\Framework\DB\Select;
use Magento\Framework\Module\Manager;
use Magento\Framework\ObjectManagerInterface;
use Magento\Store\Model\App\Emulation;
use PHPUnit\Framework\TestCase;
use Shubo\StripeCompanion\Model\CartMoney;
use Shubo\StripeCompanion\Model\CartWithoutOrder;
use Shubo\StripeCompanion\Model\StripePayments;

/**
 * Which payments at Stripe are a cart's (D-225): those the module kept, else those Stripe finds that name this cart.
 */
class StripePaymentsOfCartTest extends TestCase
{
    /** @var list<string> the queries sent to Stripe's search */
    private array $searched = [];

    /** @param array<string, string> $metadata */
    private static function intent(string $id, string $status, array $metadata = [], int $created = 200): object
    {
        return (object) [
            'id' => $id, 'status' => $status, 'amount' => 100, 'currency' => 'usd', 'created' => $created,
            'livemode' => false, 'latest_charge' => null, 'metadata' => $metadata,
        ];
    }

    /**
     * @param list<object> $kept what the module has a row of
     * @param list<object>|\Throwable $found what Stripe's search answers
     */
    private function ofCart(array $kept, array|\Throwable $found, int $now = 1000): CartMoney
    {
        $intents = new class ($kept, $found, $this->searched) {
            /**
             * @param list<object> $kept
             * @param list<object>|\Throwable $found
             * @param list<string> $searched
             */
            public function __construct(private array $kept, private array|\Throwable $found, private array &$searched)
            {
            }

            /** @param array<string, mixed> $options */
            public function retrieve(string $id, array $options): object
            {
                $intent = array_column($this->kept, null, 'id')[$id];
                if ($intent->status === 'timeout') {
                    throw new \RuntimeException('timed out');
                }
                return $intent->status === 'missing' ? throw new class ('No such payment_intent') extends \RuntimeException {
                    public function getStripeCode(): string
                    {
                        return 'resource_missing';
                    }
                } : $intent;
            }

            /** @param array<string, mixed> $options */
            public function search(array $options): object
            {
                $this->searched[] = $options['query'];
                return $this->found instanceof \Throwable ? throw $this->found : (object) ['data' => $this->found];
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
        $connection->method('fetchCol')->willReturn(array_column($kept, 'id'));
        $resource = $this->createStub(ResourceConnection::class);
        $resource->method('getConnection')->willReturn($connection);
        $resource->method('getTableName')->willReturnArgument(0);
        $om = $this->createStub(ObjectManagerInterface::class);
        $om->method('create')->willReturn($config);
        $payments = new StripePayments($om, $this->createStub(Manager::class), $resource, $this->createStub(Emulation::class));
        return $payments->ofCart(new CartWithoutOrder(12, "0000'42", 1, openedAt: 100), $now);
    }

    public function testMoneyTheModuleKnowsOfNeedsNoSearch(): void
    {
        $found = $this->ofCart([self::intent('pi_kept', 'succeeded')], new \RuntimeException('search is down'));
        $this->assertSame('pi_kept', $found->payment?->id);
        $this->assertSame([], $this->searched);
    }

    public function testOfTwoChargesTheNewerIsTheOneLookedAt(): void
    {
        $found = $this->ofCart(
            [self::intent('pi_first', 'succeeded', created: 200), self::intent('pi_second', 'succeeded', created: 700)],
            []
        );
        $this->assertSame('pi_second', $found->payment?->id);
    }

    public function testStripeIsSearchedByTheNumberWhenTheModuleHasNoMoneyOfIt(): void
    {
        $found = $this->ofCart(
            [self::intent('pi_kept', 'requires_payment_method')],
            [self::intent('pi_found', 'succeeded', ['Quote ID' => '12'])]
        );
        $this->assertSame('pi_found', $found->payment?->id);
        $this->assertSame(["metadata['Order #']:'0000\\'42'"], $this->searched);
    }

    public function testAPaymentOfAnotherCartOrFromBeforeTheCartIsNotThisOnes(): void
    {
        $found = $this->ofCart([], [
            self::intent('pi_other', 'succeeded', ['Quote ID' => '13']),
            self::intent('pi_unnamed', 'succeeded'),
            self::intent('pi_early', 'succeeded', ['Quote ID' => '12'], 99),
        ]);
        $this->assertEquals(new CartMoney(searchAnswered: true), $found);
    }

    public function testAPaymentOfOtherKeysIsSaidToBeGone(): void
    {
        $gone = self::intent('pi_gone', 'missing');
        $found = $this->ofCart([$gone], [self::intent('pi_found', 'succeeded', ['Quote ID' => '12'])]);
        $this->assertSame(['pi_found', ['pi_gone']], [$found->payment?->id, $found->gone]);
        $this->assertEquals(new CartMoney(gone: ['pi_gone'], hasRow: true, searchAnswered: true), $this->ofCart([$gone], []));
    }

    public function testAFailedSearchLeavesWhatTheKnownPaymentsSay(): void
    {
        $down = new \RuntimeException('search is down');
        $unpaid = self::intent('pi_kept', 'requires_payment_method');
        $this->assertEquals(new CartMoney(hasRow: true, searchError: $down), $this->ofCart([$unpaid], $down));
        $this->assertEquals(new CartMoney(searchError: $down), $this->ofCart([], $down));
        $work = $this->ofCart([$unpaid, self::intent('pi_work', 'processing')], $down);
        $this->assertSame([true, $down], [$work->inWork, $work->searchError]);
    }

    public function testAKnownPaymentThatCannotBeReadIsAnException(): void
    {
        $this->expectExceptionMessage('timed out');
        $this->ofCart(
            [self::intent('pi_kept', 'requires_payment_method'), self::intent('pi_unread', 'timeout')],
            new \RuntimeException('search is down')
        );
    }

    public function testAnOldChargeHidesNoNewerPayment(): void
    {
        $now = 1_800_000_000;
        $old = self::intent('pi_old', 'succeeded', created: $now - 8 * 86400);
        // The newer one's row is lost: the search is still asked.
        $new = self::intent('pi_new', 'succeeded', ['Quote ID' => '12'], $now - 60);
        $this->assertSame('pi_new', $this->ofCart([$old], [$new], $now)->payment?->id);
        // Nothing newer: the old one is still the answer, for the shop's e-mail.
        $this->assertSame('pi_old', $this->ofCart([$old], [], $now)->payment?->id);
        $this->assertSame('pi_old', $this->ofCart([$old], new \RuntimeException('search is down'), $now)->payment?->id);
        foreach ([[], new \RuntimeException('search is down')] as $search) {
            $this->assertTrue($this->ofCart([$old, self::intent('pi_work', 'processing', created: $now - 60)], $search, $now)->inWork);
        }
    }

    public function testTheGonePaymentsAreNamedWhateverTheirOrder(): void
    {
        $key = static fn (string ...$ids): string => (new CartMoney(gone: array_values($ids)))->goneKey();
        $this->assertSame($key('a', 'b'), $key('b', 'a'));
        $this->assertNotSame($key('a'), $key('a', 'b'));
        $this->assertSame('', $key());
    }
}
