<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Test\Unit\Model;

use Magento\Sales\Api\Data\OrderAddressInterface;
use Magento\Sales\Api\Data\OrderInterface;
use Magento\Sales\Api\Data\OrderPaymentInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Shubo\StripeCompanion\Model\CartMoney;
use Shubo\StripeCompanion\Model\CartWithoutOrder;
use Shubo\StripeCompanion\Model\LostPayment;
use Shubo\StripeCompanion\Model\LostPaymentsInterface;
use Shubo\StripeCompanion\Model\LostPaymentStoreInterface;
use Shubo\StripeCompanion\Model\OrderPayment;
use Shubo\StripeCompanion\Model\Payment;
use Shubo\StripeCompanion\Model\PaymentsInterface;

/**
 * `orderPaymentByCartId`'s answer (spec 06 section 5.4): the client secret goes out only for an order that waits for
 * its payment and whose payment is open at Stripe.
 */
class OrderPaymentTest extends TestCase
{
    private const SECRET = 'the-client-secret';

    /**
     * @return array<string, mixed>
     */
    private static function answer(string $status, ?string $secret): array
    {
        return [
            'status' => $status,
            'order_number' => '000000042',
            'grand_total' => ['value' => 60.0, 'currency' => 'USD'],
            'billing_country' => 'DE',
            'shop_told' => null,
            'client_secret' => $secret,
        ];
    }

    private function order(string $state, string $method = 'stripe_payments'): OrderInterface
    {
        $payment = $this->createStub(OrderPaymentInterface::class);
        $payment->method('getMethod')->willReturn($method);
        $order = $this->createStub(OrderInterface::class);
        $order->method('getPayment')->willReturn($payment);
        $order->method('getState')->willReturn($state);
        $order->method('getIncrementId')->willReturn('000000042');
        $order->method('getStoreId')->willReturn(1);
        $order->method('getGrandTotal')->willReturn('60.0000');
        $order->method('getOrderCurrencyCode')->willReturn('USD');
        $address = $this->createStub(OrderAddressInterface::class);
        $address->method('getCountryId')->willReturn('DE');
        $order->method('getBillingAddress')->willReturn($address);
        return $order;
    }

    private function reader(
        PaymentsInterface $stripe,
        ?CartWithoutOrder $cart = null,
        LostPayment|CartMoney|\Throwable|null $lost = null,
        bool $ordered = false
    ): OrderPayment {
        $carts = $this->createStub(LostPaymentStoreInterface::class);
        $carts->method('find')->willReturn($cart);
        $carts->method('hasOrder')->willReturn($ordered);
        $payments = $this->createStub(LostPaymentsInterface::class);
        $payments->method('ofCart')->willReturnCallback(
            static fn () => $lost instanceof \Throwable ? throw $lost : ($lost instanceof CartMoney ? $lost : new CartMoney($lost))
        );
        return new OrderPayment($stripe, new NullLogger(), $carts, $payments);
    }

    /**
     * @return array<string, array{bool, LostPayment|\Throwable|null, bool, bool, int, string, bool|null}>
     */
    public static function closedCarts(): array
    {
        $taken = new LostPayment('pi', false, 6000, 'USD', 1_799_999_000, false);
        $held = new LostPayment('pi', true, 6000, 'USD', 1_799_999_000, false);
        return [
            'taken, the shop not told yet' => [true, $taken, false, false, 10, 'TAKEN_WITHOUT_ORDER', false],
            'taken, the shop told' => [true, $taken, false, true, 1000, 'TAKEN_WITHOUT_ORDER', true],
            'held' => [true, $held, false, true, 1000, 'HELD_WITHOUT_ORDER', true],
            'an order saved meanwhile' => [true, $taken, true, false, 10, 'UNKNOWN', null],
            'nothing found a moment after' => [true, null, false, false, 10, 'UNKNOWN', null],
            'nothing found later' => [true, null, false, false, 900, 'NOTHING_TAKEN', null],
            'Stripe does not answer' => [true, new \RuntimeException('down'), false, false, 1000, 'UNKNOWN', null],
            'without Stripe\'s module' => [false, $taken, false, false, 10, 'NO_PAYMENT', null],
        ];
    }

    #[DataProvider('closedCarts')]
    public function testAClosedCartWithoutAnOrderSaysWhatStripeHas(
        bool $available,
        LostPayment|\Throwable|null $lost,
        bool $ordered,
        bool $told,
        int $age,
        string $status,
        ?bool $shopTold
    ): void {
        $now = 1_800_000_000;
        $stripe = $this->createStub(PaymentsInterface::class);
        $stripe->method('available')->willReturn($available);
        $cart = new CartWithoutOrder(12, '000000042', 1, 0, 'pi', $told, touchedAt: $now - $age);
        $answer = $this->reader($stripe, $cart, $lost, $ordered)->readWithoutOrder(12, $now);
        $this->assertSame(
            ['status' => $status, 'order_number' => null, 'grand_total' => null, 'billing_country' => null, 'shop_told' => $shopTold, 'client_secret' => null],
            $answer
        );
    }

    /**
     * @return array<string, array{LostPayment|null, string}>
     */
    public static function openCarts(): array
    {
        $now = 1_800_000_000;
        return [
            'a declined card: another may be tried' => [null, 'NO_PAYMENT'],
            'charged a moment ago: the placement may still run' => [new LostPayment('pi', false, 6000, 'USD', $now - 119, false), 'UNKNOWN'],
            'charged, and no order came' => [new LostPayment('pi', false, 6000, 'USD', $now - 120, false), 'TAKEN_WITHOUT_ORDER'],
            'charged seven days ago' => [new LostPayment('pi', false, 6000, 'USD', $now - 7 * 86400, false), 'TAKEN_WITHOUT_ORDER'],
            'charged longer ago: no longer in the way' => [new LostPayment('pi', false, 6000, 'USD', $now - 7 * 86400 - 1, false), 'NO_PAYMENT'],
            'given back' => [null, 'NO_PAYMENT'],
            'held, and no order came' => [new LostPayment('pi', true, 6000, 'USD', $now - 120, false), 'HELD_WITHOUT_ORDER'],
        ];
    }

    #[DataProvider('openCarts')]
    public function testACartLeftOpenIsAskedAboutToo(?LostPayment $lost, string $status): void
    {
        $now = 1_800_000_000;
        $stripe = $this->createStub(PaymentsInterface::class);
        $stripe->method('available')->willReturn(true);
        $cart = new CartWithoutOrder(12, '000000042', 1, touchedAt: $now, open: true);
        $this->assertSame($status, $this->reader($stripe, $cart, $lost)->readWithoutOrder(12, $now)['status']);
    }

    /**
     * @return array<string, array{bool, int, string}>
     */
    public static function gonePayments(): array
    {
        return [
            'an open cart' => [true, 7 * 86400, 'UNKNOWN'],
            'a closed cart' => [false, 7 * 86400, 'UNKNOWN'],
            'an open cart, longer ago than a charge would block' => [true, 7 * 86400 + 1, 'NO_PAYMENT'],
            'a closed cart, longer ago' => [false, 7 * 86400 + 1, 'NOTHING_TAKEN'],
        ];
    }

    #[DataProvider('gonePayments')]
    public function testAPaymentOfOtherKeysMayHaveBeenCharged(bool $open, int $age, string $status): void
    {
        $now = 1_800_000_000;
        $stripe = $this->createStub(PaymentsInterface::class);
        $stripe->method('available')->willReturn(true);
        $cart = new CartWithoutOrder(12, '000000042', 1, touchedAt: $now - 5000, open: $open);
        $answer = $this->reader($stripe, $cart, new CartMoney(null, goneAt: $now - $age))->readWithoutOrder(12, $now);
        $this->assertSame($status, $answer['status']);
    }

    /**
     * @return array<string, array{bool, bool, int, string}>
     */
    public static function failedSearches(): array
    {
        return [
            'open, all known unpaid, the job failed three times too' => [true, true, 3, 'NO_PAYMENT'],
            'the search may answer in a moment' => [true, true, 2, 'UNKNOWN'],
            'a payment nobody knows to be unpaid' => [true, false, 9, 'UNKNOWN'],
            // Stripe's module closes a cart when Magento fails after the charge.
            'a closed cart' => [false, true, 9, 'UNKNOWN'],
        ];
    }

    #[DataProvider('failedSearches')]
    public function testAnOpenCartDoesNotWaitForEverForASearchThatKeepsFailing(bool $open, bool $unpaid, int $times, string $status): void
    {
        $now = 1_800_000_000;
        $stripe = $this->createStub(PaymentsInterface::class);
        $stripe->method('available')->willReturn(true);
        $cart = new CartWithoutOrder(12, '000000042', 1, touchedAt: $now - 5000, open: $open, failedSearches: $times);
        $money = new CartMoney(null, searchError: new \RuntimeException('down'), knownFree: $unpaid);
        $this->assertSame($status, $this->reader($stripe, $cart, $money)->readWithoutOrder(12, $now)['status']);
    }

    public function testASettledCartThatMeetsAFailedSearchIsLookedAtAgain(): void
    {
        $now = 1_800_000_000;
        $stripe = $this->createStub(PaymentsInterface::class);
        $stripe->method('available')->willReturn(true);
        $lost = $this->createStub(LostPaymentsInterface::class);
        $lost->method('ofCart')->willReturn(new CartMoney(null, searchError: new \RuntimeException('down'), knownFree: true));
        foreach ([[true, true, 1], [true, false, 0], [false, true, 0]] as [$open, $settled, $times]) {
            $carts = $this->createMock(LostPaymentStoreInterface::class);
            $carts->method('find')->willReturn(new CartWithoutOrder(12, '000000042', 1, touchedAt: $now, open: $open, settled: $settled));
            $carts->expects($this->exactly($times))->method('lookAgain');
            $answer = (new OrderPayment($stripe, new NullLogger(), $carts, $lost))->readWithoutOrder(12, $now);
            $this->assertSame('UNKNOWN', $answer['status']);
        }
    }

    public function testAnOldChargeDoesNotBlockAnOpenCartWhileTheSearchKeepsFailing(): void
    {
        $now = 1_800_000_000;
        $stripe = $this->createStub(PaymentsInterface::class);
        $stripe->method('available')->willReturn(true);
        $old = new LostPayment('pi', false, 6000, 'USD', $now - 8 * 86400, false);
        $money = new CartMoney($old, searchError: new \RuntimeException('down'), knownFree: true);
        foreach ([3 => 'NO_PAYMENT', 2 => 'UNKNOWN'] as $times => $status) {
            $cart = new CartWithoutOrder(12, '000000042', 1, touchedAt: $now, open: true, failedSearches: $times);
            $this->assertSame($status, $this->reader($stripe, $cart, $money)->readWithoutOrder(12, $now)['status']);
        }
    }

    public function testASecondChargeOfTheSameCartIsInTheWayAgainAndNotYetTold(): void
    {
        $now = 1_800_000_000;
        $stripe = $this->createStub(PaymentsInterface::class);
        $stripe->method('available')->willReturn(true);
        $cart = new CartWithoutOrder(12, '000000042', 1, 0, 'pi_first', true, touchedAt: $now, open: true, told: true);
        $answer = $this->reader($stripe, $cart, new LostPayment('pi_second', false, 6000, 'USD', $now - 200, false))
            ->readWithoutOrder(12, $now);
        $this->assertSame(['TAKEN_WITHOUT_ORDER', false], [$answer['status'], $answer['shop_told']]);
    }

    public function testACartNoCardOrderWasTriedFromHasNoPayment(): void
    {
        $stripe = $this->createStub(PaymentsInterface::class);
        $stripe->method('available')->willReturn(true);
        $this->assertSame('NO_PAYMENT', $this->reader($stripe)->readWithoutOrder(12)['status']);
    }

    /**
     * @param list<string>|\Throwable $statuses
     * @return array<string, mixed>
     */
    private function read(?OrderInterface $order, array|\Throwable $statuses = [], bool $available = true, bool $asked = true): array
    {
        $stripe = $this->createMock(PaymentsInterface::class);
        $stripe->method('available')->willReturn($available);
        $stripe->expects($asked ? $this->once() : $this->never())->method('ofOrder')->willReturnCallback(
            static fn (): array => $statuses instanceof \Throwable
                ? throw $statuses
                : array_map(static fn (string $status): Payment => new Payment('pi', $status, self::SECRET), $statuses)
        );
        return $this->reader($stripe)->read($order);
    }

    public function testACartWithoutAnOrderHasNoPayment(): void
    {
        $this->assertSame(
            ['status' => 'NO_PAYMENT', 'order_number' => null, 'grand_total' => null, 'billing_country' => null, 'shop_told' => null, 'client_secret' => null],
            $this->read(null, asked: false)
        );
    }

    public function testAnOrderPaidAnotherWayHasNoPaymentHere(): void
    {
        $answer = $this->read($this->order('pending_payment', 'banktransfer'), asked: false);
        $this->assertSame('NO_PAYMENT', $answer['status']);
    }

    /**
     * @return array<string, array{string, string}>
     */
    public static function settledStates(): array
    {
        return [
            'processing' => ['processing', 'PAID'],
            'complete' => ['complete', 'PAID'],
            'closed' => ['closed', 'PAID'],
        ];
    }

    #[DataProvider('settledStates')]
    public function testMagentosStateDecidesWithoutAskingStripe(string $state, string $status): void
    {
        $this->assertSame(
            self::answer($status, null),
            $this->read($this->order($state), asked: false)
        );
    }

    /**
     * @return array<string, array{list<string>, string, string|null}>
     */
    public static function payments(): array
    {
        return [
            'the bank check is open' => [['requires_action'], 'UNPAID', self::SECRET],
            'the check failed' => [['requires_payment_method'], 'UNPAID', self::SECRET],
            'paid, the webhook not here yet' => [['succeeded'], 'RECEIVED', null],
            'held' => [['requires_capture'], 'RECEIVED', null],
            'Stripe works on it' => [['processing'], 'RECEIVED', null],
            'canceled at Stripe' => [['canceled'], 'CANCELED', null],
            'none kept for the order' => [[], 'UNKNOWN', null],
            'an open one beside a paid one' => [['requires_action', 'succeeded'], 'RECEIVED', null],
            'an open one beside one Stripe works on' => [['requires_action', 'processing'], 'RECEIVED', null],
            'a status Stripe adds one day' => [['something_new'], 'UNKNOWN', null],
        ];
    }

    /**
     * @param list<string> $statuses
     */
    #[DataProvider('payments')]
    public function testAnUnpaidOrderIsAnsweredFromStripe(array $statuses, string $status, ?string $secret): void
    {
        $this->assertSame(
            self::answer($status, $secret),
            $this->read($this->order('pending_payment'), $statuses)
        );
    }

    /**
     * @return array<string, array{list<string>|\Throwable, bool, string}>
     */
    public static function canceledOrders(): array
    {
        return [
            'its payment canceled' => [['canceled'], true, 'CANCELED'],
            'its payment still open, for a moment' => [['requires_action'], true, 'CANCELED'],
            'paid in the same moment' => [['succeeded'], true, 'RECEIVED'],
            'Stripe works on it' => [['processing'], true, 'RECEIVED'],
            'Stripe does not answer' => [new \RuntimeException('no answer'), true, 'UNKNOWN'],
            'without Stripe\'s module' => [[], false, 'CANCELED'],
        ];
    }

    /**
     * @param list<string>|\Throwable $statuses
     */
    #[DataProvider('canceledOrders')]
    public function testACanceledOrderNeverHidesMoneyTakenNorGivesTheSecret(array|\Throwable $statuses, bool $available, string $status): void
    {
        $this->assertSame(
            self::answer($status, null),
            $this->read($this->order('canceled'), $statuses, $available, $available)
        );
    }

    /**
     * @return array<string, array{string, list<string>, string}>
     */
    public static function heldOrders(): array
    {
        return [
            'on hold, paid' => ['holded', ['succeeded'], 'RECEIVED'],
            'in review, the money held' => ['payment_review', ['requires_capture'], 'RECEIVED'],
            'on hold, not paid' => ['holded', ['requires_action'], 'UNKNOWN'],
            'on hold, its payment canceled' => ['holded', ['canceled'], 'UNKNOWN'],
        ];
    }

    /**
     * @param list<string> $statuses
     */
    #[DataProvider('heldOrders')]
    public function testAnOrderOnHoldOrInReviewNeverGivesTheSecret(string $state, array $statuses, string $status): void
    {
        $this->assertSame(self::answer($status, null), $this->read($this->order($state), $statuses));
    }

    public function testAnOpenPaymentWithoutItsSecretIsNotCalledCanceled(): void
    {
        $stripe = $this->createStub(PaymentsInterface::class);
        $stripe->method('available')->willReturn(true);
        $stripe->method('ofOrder')->willReturn([new Payment('pi', 'requires_action')]);
        $answer = $this->reader($stripe)->read($this->order('pending_payment'));
        $this->assertSame('UNKNOWN', $answer['status']);
    }

    public function testStripeNotAnsweringIsUnknown(): void
    {
        $answer = $this->read($this->order('pending_payment'), new \RuntimeException('no answer'));
        $this->assertSame('UNKNOWN', $answer['status']);
        $this->assertNull($answer['client_secret']);
    }

    public function testWithoutStripesModuleTheStateIsUnknown(): void
    {
        $answer = $this->read($this->order('pending_payment'), available: false, asked: false);
        $this->assertSame('UNKNOWN', $answer['status']);
    }
}
