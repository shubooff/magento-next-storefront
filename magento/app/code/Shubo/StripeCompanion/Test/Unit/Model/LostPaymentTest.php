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
    private static function intent(string $id, string $status, bool $refunded = false, int $created = 100, int $charged = 160): object
    {
        return (object) [
            'id' => $id,
            'status' => $status,
            'amount' => 21960,
            'currency' => 'usd',
            'created' => $created,
            'livemode' => false,
            'latest_charge' => (object) ['refunded' => $refunded, 'created' => $charged],
        ];
    }

    public function testMoneyTakenOrHeldIsFoundBesideAnOpenPayment(): void
    {
        $found = LostPayment::among([self::intent('pi_open', 'requires_payment_method'), self::intent('pi_taken', 'succeeded')]);
        $this->assertSame(['pi_taken', false, 'USD', 160], [$found?->id, $found?->held, $found?->currency, $found?->createdAt]);
        $this->assertTrue(LostPayment::among([self::intent('pi_held', 'requires_capture')])?->held);
    }

    public function testThePaymentChargedLastIsNamedWhateverItsKindOrItsCreation(): void
    {
        // Made first, charged last.
        $found = LostPayment::among([
            self::intent('pi_made_last', 'succeeded', created: 500, charged: 600),
            self::intent('pi_charged_last', 'succeeded', created: 100, charged: 900),
        ]);
        $this->assertSame(['pi_charged_last', 900], [$found?->id, $found?->createdAt]);
        // An old one taken does not hide a new one held.
        $found = LostPayment::among([
            self::intent('pi_old', 'succeeded', created: 100, charged: 160),
            self::intent('pi_held', 'requires_capture', created: 900, charged: 960),
        ]);
        $this->assertSame(['pi_held', true], [$found?->id, $found?->held]);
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

    public function testMoneyFromBeforeTheGivenTimeIsLeftOut(): void
    {
        $intents = [self::intent('pi', 'succeeded', created: 100, charged: 160)];
        $this->assertSame('pi', LostPayment::among($intents, 160)?->id);
        $this->assertNull(LostPayment::among($intents, 161));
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
