<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Test\Unit\Model;

use PHPUnit\Framework\TestCase;
use Shubo\E2eFixtures\Model\BridgePort;

class BridgePortTest extends TestCase
{
    public function testOnlyThePortChanges(): void
    {
        $this->assertSame(
            'http://shop.test:41234/api/revalidate',
            BridgePort::withPort('http://shop.test:3000/api/revalidate', 41234)
        );
        $this->assertSame(
            'https://shop.example:8443/api/revalidate?x=1',
            BridgePort::withPort('https://shop.example/api/revalidate?x=1', 8443)
        );
        $this->assertSame('http://[::1]:4000/hook', BridgePort::withPort('http://[::1]:3000/hook', 4000));
    }

    public function testAUrlWithoutHostIsLeftAlone(): void
    {
        $this->assertNull(BridgePort::withPort('/api/revalidate', 4000));
    }

    public function testThePortLapses(): void
    {
        $this->assertSame(4000, BridgePort::active(['port' => 4000, 'until' => 1_000], 999));
        $this->assertNull(BridgePort::active(['port' => 4000, 'until' => 1_000], 1_000));
        $this->assertNull(BridgePort::active(['port' => 70_000, 'until' => 1_000], 1));
        $this->assertNull(BridgePort::active(['port' => '4000', 'until' => 1_000], 1));
        $this->assertNull(BridgePort::active([], 1));
    }

    public function testChangeIsCompareAndSet(): void
    {
        $saved = null;
        $flags = $this->createStub(\Magento\Framework\FlagManager::class);
        $flags->method('getFlagData')->willReturnCallback(function () use (&$saved) {
            return $saved;
        });
        $flags->method('saveFlag')->willReturnCallback(function ($code, $data) use (&$saved) {
            $saved = $data;
            return true;
        });
        $flags->method('deleteFlag')->willReturnCallback(function () use (&$saved) {
            $saved = null;
            return true;
        });
        $port = new BridgePort($flags);

        $this->assertTrue($port->change(4000, 0, 100));
        $this->assertFalse($port->change(5000, 0, 101), 'a second run cannot take a port in force');
        $this->assertFalse($port->change(0, 5000, 102), 'nor release another run\'s');
        $this->assertSame(4000, $port->current(103));
        $this->assertTrue($port->change(5000, 0, 100 + BridgePort::TTL), 'a lapsed one counts as none');
        $this->assertTrue($port->change(0, 5000, 100 + BridgePort::TTL));
        $this->assertNull($port->current(100 + BridgePort::TTL));
    }
}
