<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Test\Unit\Model;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Shubo\StripeCompanion\Model\LostPayment;

/**
 * Which of a cart's payments counts as the shop having the shopper's money, and how it is written.
 */
class LostPaymentTest extends TestCase
{
    private static function intent(string $id, string $status, bool $refunded = false, int $created = 100): object
    {
        return (object) [
            'id' => $id,
            'status' => $status,
            'amount' => 21960,
            'currency' => 'usd',
            'created' => $created,
            'livemode' => false,
            'latest_charge' => (object) ['refunded' => $refunded, 'created' => 160],
        ];
    }

    public function testMoneyTakenComesBeforeMoneyHeld(): void
    {
        $found = LostPayment::among([
            self::intent('pi_open', 'requires_payment_method'),
            self::intent('pi_held', 'requires_capture'),
            self::intent('pi_taken', 'succeeded'),
        ]);
        $this->assertSame(['pi_taken', false, 'USD', 160], [$found?->id, $found?->held, $found?->currency, $found?->createdAt]);
        $this->assertTrue(LostPayment::among([self::intent('pi_held', 'requires_capture')])?->held);
    }

    public function testTheNewestPaymentIsNamed(): void
    {
        $found = LostPayment::among([self::intent('pi_old', 'succeeded'), self::intent('pi_new', 'succeeded', created: 900)]);
        $this->assertSame('pi_new', $found?->id);
    }

    public function testMoneyGivenBackOrNeverTakenIsNone(): void
    {
        $this->assertNull(LostPayment::among([]));
        $this->assertNull(LostPayment::among([
            self::intent('pi_back', 'succeeded', true),
            self::intent('pi_canceled', 'canceled'),
            self::intent('pi_open', 'requires_action'),
        ]));
    }

    public function testAPaymentStripeWorksOnIsNotDecided(): void
    {
        $this->expectException(\RuntimeException::class);
        LostPayment::among([self::intent('pi', 'processing')]);
    }

    /**
     * @return array<string, array{string, int, float}>
     */
    public static function amounts(): array
    {
        return [
            'cents' => ['USD', 21960, 219.6],
            'no decimals' => ['JPY', 5000, 5000.0],
            'three decimals' => ['KWD', 1500, 1.5],
            'none, counted in hundredths' => ['ISK', 500000, 5000.0],
        ];
    }

    #[DataProvider('amounts')]
    public function testTheAmountIsWrittenAsMagentoDoes(string $currency, int $amount, float $value): void
    {
        $this->assertSame($value, (new LostPayment('pi', false, $amount, $currency, 0, false))->value());
    }

    public function testTheDashboardLinkNamesTestMode(): void
    {
        $this->assertSame('https://dashboard.stripe.com/payments/pi_1', (new LostPayment('pi_1', false, 1, 'USD', 0, true))->dashboardUrl());
        $this->assertSame('https://dashboard.stripe.com/test/payments/pi_1', (new LostPayment('pi_1', false, 1, 'USD', 0, false))->dashboardUrl());
    }
}
