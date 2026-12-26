<?php
declare(strict_types=1);

namespace Shubo\Smoke\Test\Integration;

use Magento\TestFramework\TestCase\AbstractBackendController;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * The admin's pages open without Advanced Reporting and without Adobe's usage tracking (#459, D-249).
 *
 * @magentoAppArea adminhtml
 * @magentoDbIsolation enabled
 */
final class AdminPagesTest extends AbstractBackendController
{
    #[DataProvider('pages')]
    public function testThePageOpens(string $path, string $expected): void
    {
        $this->dispatch($path);

        self::assertSame(200, $this->getResponse()->getHttpResponseCode());
        $body = (string) $this->getResponse()->getBody();
        self::assertStringContainsString($expected, $body);
        self::assertStringNotContainsString('Advanced Reporting', $body);
        // Adobe's tracking of how the admin is used: its script's data, the two hosts and its question to the admin.
        foreach (['adminAnalyticsMetadata', 'adobedtm', 'aptrinsic', 'admin_usage_notification'] as $tracking) {
            self::assertStringNotContainsString($tracking, $body);
        }
    }

    /**
     * @return array<string, array{string, string}>
     */
    public static function pages(): array
    {
        return [
            'Dashboard' => ['backend/admin/dashboard/index', 'Lifetime Sales'],
            'Reports > Orders' => ['backend/reports/report_sales/sales', 'Orders Report'],
            'Reports > Products in Cart' => ['backend/reports/report_shopcart/product', 'Products in Cart'],
            'System > Integrations' => ['backend/admin/integration/index', 'Add New Integration'],
            'Stores > Configuration' => ['backend/admin/system_config/index', 'Configuration'],
        ];
    }
}
