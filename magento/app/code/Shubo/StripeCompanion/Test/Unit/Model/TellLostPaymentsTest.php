<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Test\Unit\Model;

use PHPUnit\Framework\TestCase;
use Psr\Log\AbstractLogger;
use Shubo\StripeCompanion\Model\CartWithoutOrder;
use Shubo\StripeCompanion\Model\LostPayment;
use Shubo\StripeCompanion\Model\LostPaymentMailInterface;
use Shubo\StripeCompanion\Model\LostPaymentsInterface;
use Shubo\StripeCompanion\Model\LostPaymentStoreInterface;
use Shubo\StripeCompanion\Model\PaymentsInterface;
use Shubo\StripeCompanion\Model\ShopNotReachable;
use Shubo\StripeCompanion\Model\TellLostPayments;

/**
 * A payment without an order (D-225): the shop is told first, then the shopper, each once; a cart with an order, or with
 * no money at Stripe, tells nobody.
 */
class TellLostPaymentsTest extends TestCase
{
    private const NOW = 1_800_000_000;

    /** @var list<string> what happened, in order */
    private array $steps = [];
    /** @var list<string> */
    private array $logged = [];

    /**
     * @param array<string, \Throwable> $failures by step
     * @param list<int> $givenUp
     */
    private function runWith(
        CartWithoutOrder $cart,
        LostPayment|\Throwable|null $payment,
        bool $ordered = false,
        array $failures = [],
        bool $available = true,
        array $givenUp = []
    ): void {
        $step = function (string $name) use ($failures): void {
            if (isset($failures[$name])) {
                throw $failures[$name];
            }
            $this->steps[] = $name;
        };
        $store = $this->createStub(LostPaymentStoreInterface::class);
        $store->method('due')->willReturn([$cart]);
        $store->method('hasOrder')->willReturn($ordered);
        $store->method('found')->willReturnCallback(static fn () => $step('found'));
        $store->method('shopTold')->willReturnCallback(static fn () => $step('shop recorded'));
        $store->method('close')->willReturnCallback(static fn ($cart, string $outcome) => $step("closed: $outcome"));
        $store->method('retryAt')->willReturnCallback(
            static fn ($cart, int $attempts, int $at) => $step("again: $attempts, " . ($at - self::NOW) . ' s')
        );
        $store->method('giveUp')->willReturn($givenUp);
        $payments = $this->createStub(LostPaymentsInterface::class);
        $payments->method('ofCart')->willReturnCallback(
            static fn () => $payment instanceof \Throwable ? throw $payment : $payment
        );
        $stripe = $this->createStub(PaymentsInterface::class);
        $stripe->method('available')->willReturn($available);
        $mail = $this->createStub(LostPaymentMailInterface::class);
        $mail->method('toShop')->willReturnCallback(static fn () => $step('shop'));
        $mail->method('toShopper')->willReturnCallback(static fn () => $step('shopper'));
        $logger = new class ($this->logged) extends AbstractLogger {
            /** @param list<string> $lines */
            public function __construct(private array &$lines)
            {
            }

            public function log($level, string|\Stringable $message, array $context = []): void
            {
                $this->lines[] = $level . ' ' . $message . ' ' . json_encode($context, JSON_THROW_ON_ERROR);
            }
        };
        (new TellLostPayments($store, $payments, $stripe, $mail, $logger))->run(self::NOW);
    }

    private function cart(int $attempts = 0, ?string $paymentId = null, bool $shopTold = false): CartWithoutOrder
    {
        return new CartWithoutOrder(12, '000000042', 1, $attempts, $paymentId, $shopTold);
    }

    private function payment(): LostPayment
    {
        return new LostPayment('pi_secretive', false, 21960, 'usd', self::NOW - 1000, false);
    }

    public function testTheShopIsToldBeforeTheShopper(): void
    {
        $this->runWith($this->cart(), $this->payment());
        $this->assertSame(['found', 'shop', 'shop recorded', 'shopper', 'closed: told'], $this->steps);
        $this->assertCount(1, $this->logged);
        $this->assertStringStartsWith('critical ', $this->logged[0]);
        $this->assertStringNotContainsString('pi_', implode($this->logged));
    }

    public function testACartWithNoMoneyAtStripeTellsNobody(): void
    {
        $this->runWith($this->cart(), null);
        $this->assertSame(['closed: none'], $this->steps);
        $this->assertSame([], $this->logged);
    }

    public function testACartTouchedAgainIsNotToldTwiceOfOnePayment(): void
    {
        $this->runWith(new CartWithoutOrder(12, '000000042', 1, 0, 'pi_secretive', true, open: true, told: true), $this->payment());
        $this->assertSame(['closed: told'], $this->steps);
    }

    public function testAPaymentYoungerThanTheQuietTimeTellsNobodyYet(): void
    {
        // Declined long ago, charged a moment ago: the order of the second attempt can be on its way.
        $cart = new CartWithoutOrder(12, '000000042', 1, touchedAt: self::NOW - 7200, open: true);
        $young = new LostPayment('pi_secretive', false, 21960, 'USD', self::NOW - 899, false);
        $this->runWith($cart, $young);
        $this->assertSame(['again: 0, 1 s'], $this->steps);
        $this->assertSame([], $this->logged);
        $this->runWith($cart, new LostPayment('pi_secretive', false, 21960, 'USD', self::NOW - 900, false));
        $this->assertContains('closed: told', $this->steps);
    }

    public function testAnotherPaymentOfTheSameCartIsToldAnew(): void
    {
        $this->runWith(new CartWithoutOrder(12, '000000042', 1, 0, 'pi_before', true, open: true, told: true), $this->payment());
        $this->assertSame(['found', 'shop', 'shop recorded', 'shopper', 'closed: told'], $this->steps);
    }

    public function testAShopThatCannotBeToldLeavesAnErrorAtTheFirstTryAndWarningsAfterIt(): void
    {
        // Eight days after the charge: the cart can be ordered from again, and the error is still written.
        $payment = new LostPayment('pi_secretive', false, 21960, 'USD', self::NOW - 8 * 86400, false);
        $this->runWith($this->cart(attempts: 9), $payment, failures: ['shop' => new ShopNotReachable()]);
        $this->assertSame(['found', 'again: 10, 3600 s'], $this->steps);
        $this->assertStringStartsWith('warning ', $this->logged[1]);
        $this->assertStringContainsString('ShopNotReachable', $this->logged[1]);
        $this->runWith($this->cart(), $payment, failures: ['shop' => new ShopNotReachable()]);
        $this->assertStringStartsWith('error ', $this->logged[3]);
    }

    public function testACartNeverSettledIsLoggedOnceItIsGivenUp(): void
    {
        $this->runWith($this->cart(), null, givenUp: [77]);
        $this->assertCount(1, $this->logged);
        $this->assertStringStartsWith('error ', $this->logged[0]);
        $this->assertStringContainsString('77', $this->logged[0]);
    }

    public function testNothingFoundIsLookedForAgainWhileStripesSearchCanBeBehind(): void
    {
        $this->runWith(new CartWithoutOrder(12, '000000042', 1, touchedAt: self::NOW - 1000), null);
        $this->assertSame(['again: 0, 900 s'], $this->steps);
    }

    public function testAnOrderSeenAtTheSecondLookTellsNobody(): void
    {
        $this->runWith($this->cart(), $this->payment(), ordered: true);
        $this->assertSame(['closed: ordered'], $this->steps);
    }

    public function testTheShopsMailIsTriedAgainAndTheShopperWaitsForIt(): void
    {
        $failure = new \RuntimeException('no mail server at secret@host');
        $this->runWith($this->cart(attempts: 2), $this->payment(), failures: ['shop' => $failure]);
        $this->assertSame(['found', 'again: 3, 240 s'], $this->steps);
        $this->assertStringNotContainsString('secret@host', implode($this->logged));
    }

    public function testOnlyTheShoppersMailIsTriedAgainOnceTheShopWasTold(): void
    {
        $this->runWith($this->cart(1, 'pi_secretive', true), $this->payment());
        $this->assertSame(['found', 'shopper', 'closed: told'], $this->steps);
    }

    public function testMoneyGivenBackBeforeAnyoneWasToldTellsNobody(): void
    {
        $this->runWith($this->cart(1, 'pi_secretive'), null);
        $this->assertSame(['closed: returned'], $this->steps);
    }

    public function testStripeNotAnsweringIsTriedAgainAtMostAnHourApart(): void
    {
        $this->runWith($this->cart(attempts: 20), new \RuntimeException('down'));
        $this->assertSame(['again: 21, 3600 s'], $this->steps);
    }

    public function testWithoutStripesModuleNothingIsRead(): void
    {
        $this->runWith($this->cart(), $this->payment(), available: false);
        $this->assertSame([], $this->steps);
    }
}
