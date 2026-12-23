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
use Shubo\StripeCompanion\Model\CartWithoutOrder;
use Shubo\StripeCompanion\Model\LostPayment;
use Shubo\StripeCompanion\Model\StripePayments;

/**
 * Which payments at Stripe are a cart's (D-225): those the module kept, else those Stripe finds that name this cart.
 */
class StripePaymentsOfCartTest extends TestCase
{
    /** @var list<string> the queries sent to Stripe's search */
    private array $searched = [];

    /** @param array<string, string> $metadata */
    private static function intent(string $id, string $status, array $metadata = [], int $created = 200, ?string $email = null): object
    {
        return (object) [
            'id' => $id, 'status' => $status, 'amount' => 100, 'currency' => 'usd', 'created' => $created,
            'livemode' => false, 'latest_charge' => (object) ['refunded' => false, 'billing_details' => (object) ['email' => $email]], 'metadata' => $metadata,
        ];
    }

    /**
     * @param list<object> $kept what the module has a row of
     * @param list<object>|\Throwable $found what Stripe's search answers
     */
    private function ofCart(array $kept, array|\Throwable $found, string $number = "0000'42"): ?LostPayment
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
        return $payments->ofCart(new CartWithoutOrder(12, $number, 1, openedAt: 100, email: 'anna@example.com'));
    }

    public function testMoneyTheModuleKnowsOfNeedsNoSearch(): void
    {
        $found = $this->ofCart([self::intent('pi_kept', 'succeeded')], new \RuntimeException('search is down'));
        $this->assertSame('pi_kept', $found?->id);
        $this->assertSame([], $this->searched);
    }

    public function testOfTwoChargesTheNewerIsTheOneLookedAt(): void
    {
        $found = $this->ofCart(
            [self::intent('pi_first', 'succeeded', created: 200), self::intent('pi_second', 'succeeded', created: 700_000)],
            []
        );
        $this->assertSame('pi_second', $found?->id);
    }

    public function testStripeIsSearchedByTheCartWhenTheModuleHasNoMoneyOfIt(): void
    {
        $found = $this->ofCart(
            [self::intent('pi_kept', 'requires_payment_method')],
            [self::intent('pi_found', 'succeeded', ['Quote ID' => '12'])]
        );
        $this->assertSame('pi_found', $found?->id);
        $this->assertSame(["metadata['Quote ID']:'12'"], $this->searched);
    }

    public function testAPaymentOfAnotherCartOrFromBeforeTheCartIsNotThisOnes(): void
    {
        $this->assertNull($this->ofCart([], [
            self::intent('pi_number', 'succeeded', ['Order #' => '000000043']),
            self::intent('pi_email', 'succeeded', [], 200, 'someone@example.com'),
            self::intent('pi_early', 'succeeded', [], 99),
        ]));
    }

    public function testACartThatKeptNoNumberIsFoundByItsId(): void
    {
        $found = $this->ofCart([], [self::intent('pi', 'succeeded', ['Order #' => '000000043'], 200, 'Anna@example.com')], '');
        $this->assertSame('pi', $found?->id);
    }

    public function testAPaymentOfOtherKeysIsPassedOver(): void
    {
        $gone = self::intent('pi_gone', 'missing');
        $this->assertSame('pi_found', $this->ofCart([$gone], [self::intent('pi_found', 'succeeded')])?->id);
        $this->assertNull($this->ofCart([$gone], []));
    }

    public function testAFailedSearchIsNoAnswer(): void
    {
        $this->expectExceptionMessage('search is down');
        $this->ofCart([self::intent('pi_kept', 'requires_payment_method')], new \RuntimeException('search is down'));
    }
}
