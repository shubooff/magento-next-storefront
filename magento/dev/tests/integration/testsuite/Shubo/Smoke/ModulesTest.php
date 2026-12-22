<?php
declare(strict_types=1);

namespace Shubo\Smoke\Test\Integration;

use Magento\Framework\Module\ModuleListInterface;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;

/**
 * The tests' own Magento runs the modules a shop runs: what the committed config.php has off is off here (#64).
 */
final class ModulesTest extends TestCase
{
    public function testTheModulesOffInConfigPhpAreOffHere(): void
    {
        $committed = (require BP . '/app/etc/config.php')['modules'];
        $on = Bootstrap::getObjectManager()->get(ModuleListInterface::class)->getNames();

        self::assertArrayHasKey('StripeIntegration_Tax', $committed);
        self::assertSame(0, $committed['StripeIntegration_Tax'], "Stripe's tax module is off (D-222).");
        self::assertContains('StripeIntegration_Payments', $on);
        self::assertSame(
            [],
            array_values(array_intersect(array_keys($committed, 0, true), $on)),
            'Run cli/setup: it writes the tests\' module list from config.php.'
        );
    }
}
