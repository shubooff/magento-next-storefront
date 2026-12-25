<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Test\Unit\Model;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\AbstractLogger;
use Shubo\StripeCompanion\Model\CartMoney;
use Shubo\StripeCompanion\Model\CartWithoutOrder;
use Shubo\StripeCompanion\Model\LostPayment;
use Shubo\StripeCompanion\Model\LostPaymentMailInterface;
use Shubo\StripeCompanion\Model\LostPaymentsInterface;
use Shubo\StripeCompanion\Model\LostPaymentStoreInterface;
use Shubo\StripeCompanion\Model\PaymentsInterface;
use Shubo\StripeCompanion\Model\ShopNoticeInterface;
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
    /** @var list<int> what each look wrote as the failed searches in a row */
    private array $failedSearches = [];
    /** @var list<array{string, int}> what each look wrote as gone, and when */
    private array $gone = [];

    /**
     * @param array<string, \Throwable> $failures by step
     * @param list<int> $givenUp
     */
    private function runWith(
        CartWithoutOrder $cart,
        LostPayment|CartMoney|\Throwable|null $payment,
        bool $ordered = false,
        array $failures = [],
        bool $available = true,
        array $givenUp = [],
        bool $known = false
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
        $store->method('looked')->willReturnCallback(function ($cart, int $failed): void {
            $this->failedSearches[] = $failed;
        });
        $store->method('outageSaid')->willReturn($known);
        $store->method('outageIsSaid')->willReturnCallback(static fn () => $step('outage said'));
        $store->method('outageIsOver')->willReturnCallback(static fn () => $step('outage over'));
        $notice = $this->createStub(ShopNoticeInterface::class);
        $store->method('goneSince')->willReturnCallback(function ($cart, string $key, int $now): ?int {
            $this->gone[] = [$key, $now];
            return $key === '' ? null : $now;
        });
        $store->method('goneIsSaid')->willReturnCallback(static fn ($cart, string $key) => $step("gone said: $key"));
        $notice->method('paymentGone')->willReturnCallback(static fn () => $step('notice: gone'));
        $notice->method('searchKeepsFailing')->willReturnCallback(static fn () => $step('notice: search'));
        $payments = $this->createStub(LostPaymentsInterface::class);
        $payments->method('ofCart')->willReturnCallback(
            static fn () => $payment instanceof \Throwable ? throw $payment : ($payment instanceof CartMoney ? $payment : new CartMoney($payment, searchAnswered: true))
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
        (new TellLostPayments($store, $payments, $stripe, $mail, $notice, $logger))->run(self::NOW);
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

    public function testAPaymentOfChangedKeysIsSaidAtTheFirstLookWhateverTheSearchSays(): void
    {
        $key = md5('pi_secretive');
        $said = ['notice: gone', "gone said: $key"];
        $gone = new CartMoney(gone: ['pi_secretive'], hasRow: true, searchAnswered: true);
        $this->runWith($this->cart(), $gone);
        $this->assertSame([...$said, 'closed: gone'], $this->steps);
        // From here its seven days run.
        $this->assertSame([[$key, self::NOW]], $this->gone);
        // Found under the old keys, and the e-mail was not out yet: the money was not given back.
        $this->steps = [];
        $this->runWith($this->cart(1, 'pi_secretive'), $gone);
        $this->assertSame([...$said, 'closed: gone'], $this->steps);
        $this->steps = [];
        $this->runWith($this->cart(), new CartMoney(gone: ['pi_secretive'], hasRow: true, searchError: new \RuntimeException('down')));
        $this->assertSame([...$said, 'again: 1, 60 s'], $this->steps);
    }

    public function testAGonePaymentIsNotSaidAgainButAnotherOneIs(): void
    {
        $gone = new CartMoney(gone: ['pi_secretive'], hasRow: true, searchAnswered: true);
        $this->runWith(new CartWithoutOrder(12, '000000042', 1, open: true, goneSaid: md5('pi_secretive')), $gone);
        $this->assertSame(['closed: gone'], $this->steps);
        $this->assertSame([], $this->logged);
        // Another payment, after another change of keys.
        $this->steps = [];
        $this->runWith(new CartWithoutOrder(12, '000000042', 1, goneSaid: md5('pi_before')), $gone);
        $this->assertSame(['notice: gone', 'gone said: ' . md5('pi_secretive'), 'closed: gone'], $this->steps);
    }

    public function testASearchThatKeepsFailingIsSaidOnceForTheShop(): void
    {
        $failed = new CartMoney(hasRow: true, searchError: new \RuntimeException('search of acct_secretive is off'));
        $cart = static fn (int $times): CartWithoutOrder => new CartWithoutOrder(12, '000000042', 1, $times, failedSearches: $times);
        foreach ([
            [0, false, ['again: 1, 60 s']],
            [1, false, ['again: 2, 120 s']],
            [2, false, ['notice: search', 'outage said', 'again: 3, 240 s']],
            // Said before, by this cart or by one that is settled since.
            [2, true, ['again: 3, 240 s']],
            [3, true, ['again: 4, 480 s']],
        ] as [$times, $known, $steps]) {
            $this->steps = [];
            $this->runWith($cart($times), $failed, known: $known);
            $this->assertSame($steps, $this->steps);
        }
        $this->assertStringNotContainsString('acct_', implode($this->logged));
    }

    public function testAFailingSearchDoesNotKeepMoneyThatIsThereFromBeingTold(): void
    {
        $old = new LostPayment('pi_secretive', false, 21960, 'USD', self::NOW - 8 * 86400, false);
        $money = new CartMoney($old, hasRow: true, searchError: new \RuntimeException('down'));
        $this->runWith($this->cart(), $money);
        $this->assertSame(['found', 'shop', 'shop recorded', 'shopper', 'closed: told'], $this->steps);
        // Told before and looked at again for the search alone: nobody hears twice, and the looks go on.
        $this->steps = [];
        $this->runWith(new CartWithoutOrder(12, '000000042', 1, 0, 'pi_secretive', true, open: true, told: true, failedSearches: 1), $money);
        $this->assertSame(['again: 1, 60 s'], $this->steps);
    }

    /**
     * @return array<string, array{CartMoney|\Throwable, array<string, \Throwable>, int}>
     */
    public static function looks(): array
    {
        $down = new \RuntimeException('down');
        $old = new LostPayment('pi', false, 100, 'USD', self::NOW - 8 * 86400, false);
        $young = new LostPayment('pi', false, 100, 'USD', self::NOW - 100, false);
        return [
            'the search failed' => [new CartMoney(searchError: $down), [], 4],
            'and one is in work' => [new CartMoney(inWork: true, searchError: $down), [], 4],
            'and the shop\'s e-mail failed' => [new CartMoney($old, searchError: $down), ['shop' => new ShopNotReachable()], 4],
            'and all was told' => [new CartMoney($old, searchError: $down), [], 4],
            'the search answered' => [new CartMoney(searchAnswered: true), [], 0],
            'the search found one in work' => [new CartMoney(inWork: true, searchAnswered: true), [], 0],
            'the search found one, and the e-mail failed' => [new CartMoney($old, searchAnswered: true), ['shop' => new ShopNotReachable()], 0],
            'a row shows the money' => [new CartMoney($young), [], 0],
            'a row cannot be read, so the search was not asked' => [$down, [], 0],
        ];
    }

    /**
     * @param array<string, \Throwable> $failures
     */
    #[DataProvider('looks')]
    public function testALookWhoseSearchFailedAddsOneAndAnyOtherSetsTheCountToNought(CartMoney|\Throwable $answer, array $failures, int $count): void
    {
        $this->runWith(new CartWithoutOrder(12, '000000042', 1, failedSearches: 3), $answer, failures: $failures);
        $this->assertSame([$count], $this->failedSearches);
    }

    public function testASearchThatAnswersAgainStartsTheCountAnewAndEndsTheOutage(): void
    {
        $cart = new CartWithoutOrder(12, '000000042', 1, 2, touchedAt: self::NOW - 1000, failedSearches: 2);
        $young = new LostPayment('pi_secretive', false, 21960, 'USD', self::NOW - 100, false);
        foreach ([[null, 'again: 2, 900 s'], [$young, 'again: 2, 800 s']] as [$payment, $again]) {
            $this->steps = [];
            $this->runWith($cart, new CartMoney($payment, searchAnswered: true), known: true);
            $this->assertSame(['outage over', $again], $this->steps);
        }
        // Money its row shows: the search was not asked, so nothing is known of it.
        $this->steps = [];
        $this->runWith($cart, new CartMoney($young), known: true);
        $this->assertSame(['again: 2, 800 s'], $this->steps);
    }

    public function testWithoutStripesModuleNothingIsRead(): void
    {
        $this->runWith($this->cart(), $this->payment(), available: false);
        $this->assertSame([], $this->steps);
    }
}
