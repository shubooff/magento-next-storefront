<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Test\Unit\Model;

use Magento\Sales\Api\Data\OrderAddressInterface;
use Magento\Sales\Api\Data\OrderInterface;
use Magento\Sales\Api\Data\OrderPaymentInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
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
        return (new OrderPayment($stripe, new NullLogger()))->read($order);
    }

    public function testACartWithoutAnOrderHasNoPayment(): void
    {
        $this->assertSame(
            ['status' => 'NO_PAYMENT', 'order_number' => null, 'grand_total' => null, 'billing_country' => null, 'client_secret' => null],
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
        $answer = (new OrderPayment($stripe, new NullLogger()))->read($this->order('pending_payment'));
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
