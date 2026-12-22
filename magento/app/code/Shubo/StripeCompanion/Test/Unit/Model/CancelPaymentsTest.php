<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Test\Unit\Model;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\AbstractLogger;
use Shubo\StripeCompanion\Model\CanceledOrder;
use Shubo\StripeCompanion\Model\CancellationStoreInterface;
use Shubo\StripeCompanion\Model\CancelPayments;
use Shubo\StripeCompanion\Model\Payment;
use Shubo\StripeCompanion\Model\PaymentsInterface;

/**
 * The payments of canceled orders (spec 06 section 5.4): an open one is canceled, a paid or held one is left, and a
 * failure at Stripe is tried again and stops nothing.
 */
class CancelPaymentsTest extends TestCase
{
    private const NOW = 1_800_000_000;

    /** @var list<string> */
    private array $canceled = [];
    /** @var array<int, string> */
    private array $closed = [];
    /** @var array<int, array{int, int}> */
    private array $retries = [];
    /** @var list<string> */
    private array $logged = [];

    /**
     * @param array<string, list<Payment>|\Throwable> $payments by order number
     * @param list<CanceledOrder> $due
     * @param list<int> $reopened orders no longer canceled when their turn comes
     */
    private function runWith(array $payments, array $due, bool $available = true, array $reopened = [], ?\Throwable $refusal = null): void
    {
        $store = $this->createStub(CancellationStoreInterface::class);
        $store->method('due')->willReturn($due);
        $store->method('isStillCanceled')->willReturnCallback(
            static fn (int $id): bool => !in_array($id, $reopened, true)
        );
        $store->method('close')->willReturnCallback(function (int $id, string $outcome): void {
            $this->closed[$id] = $outcome;
        });
        $store->method('retryAt')->willReturnCallback(function (int $id, int $attempts, int $at): void {
            $this->retries[$id] = [$attempts, $at - self::NOW];
        });
        $stripe = $this->createStub(PaymentsInterface::class);
        $stripe->method('available')->willReturn($available);
        $stripe->method('ofOrder')->willReturnCallback(static function (string $number) use ($payments): array {
            $answer = $payments[$number] ?? [];
            return $answer instanceof \Throwable ? throw $answer : $answer;
        });
        $stripe->method('cancel')->willReturnCallback(function (Payment $payment) use ($refusal): void {
            if ($refusal !== null) {
                throw $refusal;
            }
            $this->canceled[] = $payment->id;
        });
        $logger = new class ($this->logged) extends AbstractLogger {
            /** @param list<string> $lines */
            public function __construct(private array &$lines)
            {
            }

            public function log($level, string|\Stringable $message, array $context = []): void
            {
                $this->lines[] = $message . ' ' . json_encode($context, JSON_THROW_ON_ERROR);
            }
        };
        (new CancelPayments($store, $stripe, $logger))->run(self::NOW);
    }

    private function order(int $id, int $attempts = 0): CanceledOrder
    {
        return new CanceledOrder($id, (string) $id, 1, $attempts);
    }

    /**
     * @return array<string, array{list<string>, list<string>, string}>
     */
    public static function statuses(): array
    {
        return [
            'waiting for a card' => [['requires_payment_method'], ['pi_0'], 'canceled'],
            'waiting for the bank check' => [['requires_action'], ['pi_0'], 'canceled'],
            'not confirmed' => [['requires_confirmation'], ['pi_0'], 'canceled'],
            'already canceled' => [['canceled'], [], 'canceled'],
            'paid' => [['succeeded'], [], 'paid'],
            'held' => [['requires_capture'], [], 'held'],
            'one paid, one open' => [['succeeded', 'requires_action'], ['pi_1'], 'paid'],
        ];
    }

    /**
     * @param list<string> $statuses
     * @param list<string> $canceled
     */
    #[DataProvider('statuses')]
    public function testOnlyAnOpenPaymentIsCanceled(array $statuses, array $canceled, string $outcome): void
    {
        $payments = [];
        foreach ($statuses as $index => $status) {
            $payments[] = new Payment('pi_' . $index, $status);
        }
        $this->runWith(['7' => $payments], [$this->order(7)]);
        $this->assertSame($canceled, $this->canceled);
        $this->assertSame([7 => $outcome], $this->closed);
        $this->assertSame([], $this->retries);
    }

    public function testWithoutStripesModuleNothingIsAsked(): void
    {
        $store = $this->createMock(CancellationStoreInterface::class);
        $store->expects($this->never())->method($this->anything());
        $stripe = $this->createStub(PaymentsInterface::class);
        $stripe->method('available')->willReturn(false);
        (new CancelPayments($store, $stripe, new \Psr\Log\NullLogger()))->run(self::NOW);
    }

    public function testAnOrderReopenedMeanwhileIsLeft(): void
    {
        $this->runWith(['7' => [new Payment('pi_0', 'requires_action')]], [$this->order(7)], reopened: [7]);
        $this->assertSame([], $this->canceled);
        $this->assertSame([], $this->closed);
    }

    public function testAFailureIsTriedAgainLaterAndTheNextOrderGoesOn(): void
    {
        $failure = new \RuntimeException('No such payment_intent: pi_secretlooking on acct_1');
        $this->runWith(
            ['7' => $failure, '8' => [new Payment('pi_8', 'requires_action')]],
            [$this->order(7), $this->order(8)]
        );
        $this->assertSame([7 => [1, 60]], $this->retries);
        $this->assertSame([8 => 'canceled'], $this->closed);
        $this->assertCount(1, $this->logged);
        $this->assertStringNotContainsString('pi_', $this->logged[0]);
        $this->assertStringNotContainsString('acct_', $this->logged[0]);
    }

    public function testAnOrderWhosePaymentIsNotFoundStaysInTheListAndIsReported(): void
    {
        $this->runWith(['7' => []], [$this->order(7, 4)]);
        $this->assertSame([7 => [5, 960]], $this->retries);
        $this->logged = [];
        $this->runWith(['7' => []], [$this->order(7, 5)]);
        $this->assertSame([7 => [6, 86400]], $this->retries);
        $this->assertStringContainsString('no payment was found', $this->logged[0]);
        $this->assertSame([], $this->closed);
    }

    public function testADatabaseErrorOnOneOrderDoesNotStopTheNext(): void
    {
        $store = $this->createMock(CancellationStoreInterface::class);
        $store->method('due')->willReturn([$this->order(7), $this->order(8)]);
        $store->method('isStillCanceled')->willReturnCallback(
            static fn (int $id): bool => $id === 7 ? throw new \RuntimeException('lock wait timeout') : true
        );
        $store->method('retryAt')->willThrowException(new \RuntimeException('connection lost'));
        $store->expects($this->once())->method('close')->with(8, 'canceled');
        $stripe = $this->createStub(PaymentsInterface::class);
        $stripe->method('available')->willReturn(true);
        $stripe->method('ofOrder')->willReturn([new Payment('pi_8', 'requires_action')]);
        (new CancelPayments($store, $stripe, new \Psr\Log\NullLogger()))->run(self::NOW);
    }

    public function testAPaymentStripeRefusesToCancelIsTriedAgain(): void
    {
        $this->runWith(
            ['7' => [new Payment('pi_0', 'requires_action')]],
            [$this->order(7, 2)],
            refusal: new \RuntimeException('succeeded')
        );
        $this->assertSame([7 => [3, 240]], $this->retries);
        $this->assertSame([], $this->closed);
    }

    public function testAPaymentStripeStillWorksOnIsLookedAtAgain(): void
    {
        $this->runWith(['7' => [new Payment('pi_0', 'processing')]], [$this->order(7, 40)]);
        $this->assertSame([7 => [41, 3600]], $this->retries);
    }
}
