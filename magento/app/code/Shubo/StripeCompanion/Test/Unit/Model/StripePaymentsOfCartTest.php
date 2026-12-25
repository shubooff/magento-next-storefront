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
    private function ofCart(array $kept, array|\Throwable $found): CartMoney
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
        return $payments->ofCart(new CartWithoutOrder(12, "0000'42", 1, openedAt: 100));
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
            [self::intent('pi_first', 'succeeded', created: 200), self::intent('pi_second', 'succeeded', created: 700_000)],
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
        $this->assertEquals(new CartMoney(null), $found);
    }

    public function testAPaymentOfOtherKeysIsSaidToBeGone(): void
    {
        $gone = self::intent('pi_gone', 'missing');
        $found = $this->ofCart([$gone], [self::intent('pi_found', 'succeeded', ['Quote ID' => '12'])]);
        $this->assertSame(['pi_found', true], [$found->payment?->id, $found->gone]);
        $this->assertEquals(new CartMoney(null, gone: true), $this->ofCart([$gone], []));
    }

    public function testAFailedSearchLeavesWhatTheKnownPaymentsSay(): void
    {
        $down = new \RuntimeException('search is down');
        $unpaid = self::intent('pi_kept', 'requires_payment_method');
        $found = $this->ofCart([$unpaid], $down);
        $this->assertSame([null, $down, true], [$found->payment, $found->searchError, $found->knownUnpaid]);
        // No row, or one that nobody can ask about any more: not known to be unpaid.
        $this->assertFalse($this->ofCart([], $down)->knownUnpaid);
        $gone = $this->ofCart([$unpaid, self::intent('pi_gone', 'missing')], $down);
        $this->assertSame([false, true], [$gone->knownUnpaid, $gone->gone]);
    }

    public function testAKnownPaymentThatCannotBeReadIsNeverUnpaid(): void
    {
        $this->expectExceptionMessage('timed out');
        $this->ofCart(
            [self::intent('pi_kept', 'requires_payment_method'), self::intent('pi_unread', 'timeout')],
            new \RuntimeException('search is down')
        );
    }

    public function testAPaymentStripeWorksOnIsNeverUnpaid(): void
    {
        $this->expectExceptionMessage('still working');
        $this->ofCart([self::intent('pi_kept', 'requires_payment_method'), self::intent('pi_work', 'processing')], new \RuntimeException('search is down'));
    }
}
