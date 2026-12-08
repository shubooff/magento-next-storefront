<?php
declare(strict_types=1);

namespace Shubo\Smoke\Test\Integration;

use Magento\Store\Model\StoreManagerInterface;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;

/**
 * Proves the integration-test install works: Magento boots against the test database.
 */
final class InstallTest extends TestCase
{
    public function testDefaultStoreViewExists(): void
    {
        $store = Bootstrap::getObjectManager()->get(StoreManagerInterface::class)->getStore('default');

        self::assertSame('default', $store->getCode());
    }
}
