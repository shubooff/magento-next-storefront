<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Test\Unit\Model;

use Magento\Customer\Model\AccountConfirmation;
use Magento\Framework\FlagManager;
use PHPUnit\Framework\TestCase;
use Shubo\E2eFixtures\Model\CartLifecycle;
use Shubo\E2eFixtures\Model\ConfirmationSwitch;
use Shubo\E2eFixtures\Plugin\ForcedAccountConfirmation;

class ConfirmationSwitchTest extends TestCase
{
    private ?array $saved = null;

    private function switch(): ConfirmationSwitch
    {
        $flags = $this->createStub(FlagManager::class);
        $flags->method('getFlagData')->willReturnCallback(fn () => $this->saved);
        $flags->method('saveFlag')->willReturnCallback(function ($code, $data) {
            $this->saved = $data;
            return true;
        });
        $flags->method('deleteFlag')->willReturnCallback(function () {
            $this->saved = null;
            return true;
        });
        return new ConfirmationSwitch($flags);
    }

    public function testChangeIsCompareAndSet(): void
    {
        $switch = $this->switch();
        $this->assertFalse($switch->isOn(100));
        $this->assertFalse($switch->change(false, true, 100), 'it cannot be turned off while off');
        $this->assertTrue($switch->change(true, false, 100));
        $this->assertTrue($switch->isOn(101));
        $this->assertFalse($switch->change(true, false, 101), 'a second run cannot take it while on');
        $this->assertTrue($switch->change(false, true, 102));
        $this->assertFalse($switch->isOn(102));
    }

    public function testItSwitchesItselfOffAfterTenMinutes(): void
    {
        $switch = $this->switch();
        $this->assertTrue($switch->change(true, false, 1_000));
        $this->assertSame(600, ConfirmationSwitch::TTL);
        $this->assertTrue($switch->isOn(1_000 + ConfirmationSwitch::TTL - 1));
        $this->assertFalse($switch->isOn(1_000 + ConfirmationSwitch::TTL));
        $this->assertTrue(
            $switch->change(true, false, 1_000 + ConfirmationSwitch::TTL),
            'a lapsed switch counts as off'
        );
        $this->assertFalse(ConfirmationSwitch::active(['until' => '2000'], 1), 'only a number counts');
        $this->assertFalse(ConfirmationSwitch::active([], 1));
    }

    public function testThePluginAsksForConfirmationOnlyWhileOn(): void
    {
        $switch = $this->switch();
        $plugin = new ForcedAccountConfirmation($switch);
        $subject = $this->createStub(AccountConfirmation::class);
        $this->assertFalse($plugin->afterIsConfirmationRequired($subject, false));
        $this->assertTrue($plugin->afterIsConfirmationRequired($subject, true), 'Magento\'s own setting stays');
        $switch->change(true, false);
        $this->assertTrue($plugin->afterIsConfirmationRequired($subject, false));
    }

    public function testOnlyTestAddressesAreTestCustomers(): void
    {
        $this->assertTrue(CartLifecycle::isTestAddress('e2e-customer-1@example.com'));
        $this->assertTrue(CartLifecycle::isTestAddress('e2e-merge-1764250000000-a1b2c3@example.com'));
        $this->assertFalse(CartLifecycle::isTestAddress('roni_cost@example.com'));
        $this->assertFalse(CartLifecycle::isTestAddress('e2e-customer@example.com.evil.test'));
        $this->assertFalse(CartLifecycle::isTestAddress('e2e-a@example.org'));
    }
}
