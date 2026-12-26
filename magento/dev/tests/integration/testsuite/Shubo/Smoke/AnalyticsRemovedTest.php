<?php
declare(strict_types=1);

namespace Shubo\Smoke\Test\Integration;

use Magento\Cron\Model\ConfigInterface as CronConfig;
use Magento\Framework\App\Filesystem\DirectoryList;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\Filesystem;
use Magento\Framework\Filesystem\Directory\WriteInterface;
use Magento\Framework\ObjectManagerInterface;
use Magento\Integration\Api\IntegrationServiceInterface;
use Magento\Integration\Api\OauthServiceInterface;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;

/**
 * cli/lib/analytics-remove.php, and a Magento installed with Advanced Reporting off (#459, D-249).
 *
 * @magentoAppArea adminhtml
 * @magentoAppIsolation enabled
 * @magentoDbIsolation enabled
 */
final class AnalyticsRemovedTest extends TestCase
{
    private const NAME = 'Magento Analytics user';

    private ObjectManagerInterface $objects;

    private ResourceConnection $resource;

    private WriteInterface $media;

    public static function setUpBeforeClass(): void
    {
        require_once BP . '/cli/lib/analytics-remove.php';
    }

    protected function setUp(): void
    {
        $this->objects = Bootstrap::getObjectManager();
        $this->resource = $this->objects->get(ResourceConnection::class);
        $this->media = $this->objects->get(Filesystem::class)->getDirectoryWrite(DirectoryList::MEDIA);
    }

    protected function tearDown(): void
    {
        $this->media->delete('analytics');
    }

    public function testAFreshInstallHasNothingOfIt(): void
    {
        self::assertSame([], shubo_remove_magento_analytics($this->objects));
        self::assertSame([], $this->analyticsJobs());
    }

    public function testWhatAnEarlierInstallLeftIsRemovedAndNothingElse(): void
    {
        $analytics = $this->integration(self::NAME, ['Magento_Analytics::analytics', 'Magento_Analytics::analytics_api']);
        $other = $this->integration('Warehouse', ['Magento_Sales::sales']);
        $this->insert('core_config_data', ['path' => 'analytics/subscription/enabled', 'value' => '1']);
        $this->insert('core_config_data', ['path' => 'analytics/general/token', 'value' => 'a-token']);
        $schedule = 'crontab/analytics/jobs/analytics_subscribe/schedule/cron_expr';
        $this->insert('core_config_data', ['path' => $schedule, 'value' => '0 * * * *']);
        $this->insert('core_config_data', ['path' => 'google/analytics/active', 'value' => '0']);
        $this->insert('flag', ['flag_code' => 'analytics_link_attempts_reverse_counter', 'flag_data' => '24']);
        $this->insert('flag', ['flag_code' => 'another_flag', 'flag_data' => '1']);
        $this->insert('cron_schedule', ['job_code' => 'analytics_collect_data', 'status' => 'pending']);
        $this->insert('cron_schedule', ['job_code' => 'another_job', 'status' => 'pending']);
        $this->media->writeFile('analytics/0a1b/data.tgz', 'an archive');

        $done = implode("\n", shubo_remove_magento_analytics($this->objects));

        self::assertStringContainsString('removed its integration', $done);
        self::assertStringContainsString('removed 3 setting(s)', $done);
        self::assertStringContainsString('removed 1 flag(s)', $done);
        self::assertStringContainsString('removed 1 scheduled cron job(s)', $done);
        self::assertStringNotContainsString('a-token', $done);
        self::assertSame([0, 0, 0, 0], $this->traces($analytics));
        self::assertSame([1, 1, 1, 1], $this->traces($other));
        self::assertSame(1, $this->rows('core_config_data', 'path', 'google/analytics/active'));
        self::assertSame(1, $this->rows('flag', 'flag_code', 'another_flag'));
        self::assertSame(1, $this->rows('cron_schedule', 'job_code', 'another_job'));
        self::assertFalse($this->media->isExist('analytics'));

        self::assertSame([], shubo_remove_magento_analytics($this->objects), 'A second run has nothing to do.');
    }

    public function testAnIntegrationOfTheSameNameWithOtherRightsIsKept(): void
    {
        $own = $this->integration(self::NAME, ['Magento_Analytics::analytics_api', 'Magento_Sales::sales']);

        self::assertStringStartsWith('kept: the integration', implode("\n", shubo_remove_magento_analytics($this->objects)));
        self::assertSame([1, 1, 1, 1], $this->traces($own));
    }

    public function testFilesThatAreNotItsExportsAreKept(): void
    {
        $this->media->writeFile('analytics/report.pdf', 'the shop\'s own');

        self::assertStringStartsWith('kept: media/analytics', implode("\n", shubo_remove_magento_analytics($this->objects)));
        self::assertTrue($this->media->isExist('analytics/report.pdf'));
    }

    /**
     * An integration with a token, and its rights written as the module's own were: core no longer knows
     * Magento_Analytics' resources once the module is off.
     *
     * @param string[] $allowed
     * @return array{int, int} the integration's and its consumer's IDs
     */
    private function integration(string $name, array $allowed): array
    {
        $integration = $this->objects->get(IntegrationServiceInterface::class)
            ->create(['name' => $name, 'status' => 1, 'all_resources' => 0, 'resource' => ['Magento_Sales::sales']]);
        $id = (int) $integration->getId();
        $consumer = (int) $integration->getConsumerId();
        $this->objects->get(OauthServiceInterface::class)->createAccessToken($consumer);
        $db = $this->resource->getConnection();
        $role = $db->fetchOne(
            $db->select()->from($this->resource->getTableName('authorization_role'), 'role_id')
                ->where('user_type = 1')->where('user_id = ?', $id)
        );
        self::assertNotFalse($role);
        // Only the one right asked for is exchanged: what core adds to every role by itself stays.
        $db->delete(
            $this->resource->getTableName('authorization_rule'),
            ['role_id = ?' => $role, 'resource_id = ?' => 'Magento_Sales::sales']
        );
        foreach ($allowed as $resource) {
            $this->insert('authorization_rule', ['role_id' => $role, 'resource_id' => $resource, 'permission' => 'allow']);
        }
        return [$id, $consumer];
    }

    /**
     * @param array{int, int} $ids
     * @return int[] rows of the integration, its consumer, its token and its role
     */
    private function traces(array $ids): array
    {
        [$id, $consumer] = $ids;
        $db = $this->resource->getConnection();
        $role = $db->select()->from($this->resource->getTableName('authorization_role'), 'COUNT(*)')
            ->where('user_type = 1')->where('user_id = ?', $id);
        return [
            $this->rows('integration', 'integration_id', $id),
            $this->rows('oauth_consumer', 'entity_id', $consumer),
            $this->rows('oauth_token', 'consumer_id', $consumer),
            (int) $db->fetchOne($role),
        ];
    }

    private function rows(string $table, string $column, int|string $value): int
    {
        $db = $this->resource->getConnection();
        return (int) $db->fetchOne(
            $db->select()->from($this->resource->getTableName($table), 'COUNT(*)')->where("$column = ?", $value)
        );
    }

    private function insert(string $table, array $row): void
    {
        $this->resource->getConnection()->insert($this->resource->getTableName($table), $row);
    }

    /**
     * @return string[]
     */
    private function analyticsJobs(): array
    {
        $jobs = [];
        foreach ($this->objects->get(CronConfig::class)->getJobs() as $group) {
            $jobs = [...$jobs, ...preg_grep('/^analytics_/', array_keys($group))];
        }
        return $jobs;
    }
}
