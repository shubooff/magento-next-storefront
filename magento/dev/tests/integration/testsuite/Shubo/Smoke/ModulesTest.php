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
        $analytics = array_filter(
            array_keys($committed),
            fn (string $name): bool => str_starts_with($name, 'Magento_') && str_ends_with($name, 'Analytics')
        );
        self::assertEqualsCanonicalizing(
            // The admin's usage tracking and Google's tag are not Advanced Reporting (D-249).
            ['Magento_AdminAnalytics', 'Magento_PageBuilderAdminAnalytics', 'Magento_GoogleAnalytics'],
            array_values(array_filter($analytics, fn (string $name): bool => $committed[$name] === 1)),
            "Magento's Advanced Reporting is off (D-249)."
        );
        self::assertSame(
            [],
            array_values(array_intersect(array_keys($committed, 0, true), $on)),
            'Run cli/setup: it writes the tests\' module list from config.php.'
        );
    }
}
