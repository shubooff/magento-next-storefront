<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Test\Unit\Model;

use Magento\Framework\Exception\InputException;
use Magento\Framework\FlagManager;
use Magento\Quote\Model\MaskedQuoteIdToQuoteIdInterface;
use PHPUnit\Framework\TestCase;
use Shubo\E2eFixtures\Model\FailedPlacement;

/**
 * The failed placement of one cart (#74): set for that cart's quote, used once and only at its own moment, lapsed after
 * TTL, other carts untouched.
 */
class FailedPlacementTest extends TestCase
{
    private const NOW = 1_800_000_000;

    private mixed $flag = null;

    private function failed(): FailedPlacement
    {
        $flags = $this->createStub(FlagManager::class);
        $flags->method('getFlagData')->willReturnCallback(fn () => $this->flag);
        $flags->method('saveFlag')->willReturnCallback(function (string $code, mixed $data) use ($flags) {
            $this->flag = $data;
            return $flags;
        });
        $flags->method('deleteFlag')->willReturnCallback(function () use ($flags) {
            $this->flag = null;
            return $flags;
        });
        $masked = $this->createStub(MaskedQuoteIdToQuoteIdInterface::class);
        $masked->method('execute')->willReturnCallback(fn (string $id): int => (int) substr($id, 5));
        return new FailedPlacement($flags, $masked);
    }

    public function testTheCartsNextOrderFailsOnceAtItsMoment(): void
    {
        $failed = $this->failed();
        $failed->set('cart-12', FailedPlacement::SAVED, self::NOW);
        $before = [FailedPlacement::REFUSED, FailedPlacement::CRASHED];
        $this->assertNull($failed->take(12, $before, self::NOW));
        $this->assertNull($failed->take(13, [FailedPlacement::SAVED], self::NOW));
        $this->assertSame(FailedPlacement::SAVED, $failed->take(12, [FailedPlacement::SAVED], self::NOW + 10));
        $this->assertNull($failed->take(12, [FailedPlacement::SAVED], self::NOW + 20));
        $this->assertNull($this->flag);
    }

    public function testAnEntryLapses(): void
    {
        $failed = $this->failed();
        $failed->set('cart-12', FailedPlacement::REFUSED, self::NOW);
        $this->assertNull($failed->take(12, [FailedPlacement::REFUSED], self::NOW + FailedPlacement::TTL));
    }

    public function testAnEmptyKindRemovesItAndOtherCartsStay(): void
    {
        $failed = $this->failed();
        $failed->set('cart-12', FailedPlacement::REFUSED, self::NOW);
        $failed->set('cart-13', FailedPlacement::CRASHED, self::NOW);
        $failed->set('cart-12', '', self::NOW);
        $this->assertNull($failed->take(12, [FailedPlacement::REFUSED], self::NOW));
        $this->assertSame(FailedPlacement::CRASHED, $failed->take(13, [FailedPlacement::CRASHED], self::NOW));
    }

    public function testAnUnknownKindIsRefused(): void
    {
        $this->expectException(InputException::class);
        $this->failed()->set('cart-12', 'later', self::NOW);
    }
}
