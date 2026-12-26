<?php
/**
 * Removes what Magento's Advanced Reporting left in a shop that had its modules on (#459, D-249).
 *
 * Run by cli/setup in the php container: php cli/lib/analytics-remove.php
 *
 * The modules are off in app/etc/config.php, which removes nothing they wrote: their integration with its OAuth
 * consumer, token and role, their settings, flags and cron jobs, and the archive of shop data under media/analytics.
 * One of the settings is a cron schedule, which would keep a job without code in Magento's schedule.
 * Safe to run again. Prints what it removed and never a value: the staging deploy's log is public.
 */
declare(strict_types=1);

use Magento\Framework\App\Bootstrap;
use Magento\Framework\App\Filesystem\DirectoryList;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\Filesystem;
use Magento\Framework\Module\ModuleListInterface;
use Magento\Framework\ObjectManagerInterface;
use Magento\Integration\Api\IntegrationServiceInterface;
use Magento\Integration\Api\OauthServiceInterface;
use Magento\Integration\Model\Integration;

/**
 * @return string[] what was done, one line each; empty when there was nothing to do
 */
function shubo_remove_magento_analytics(ObjectManagerInterface $objects): array
{
    if ($objects->get(ModuleListInterface::class)->has('Magento_Analytics')) {
        return ['kept everything: the module Magento_Analytics is on'];
    }
    $done = [];
    $resource = $objects->get(ResourceConnection::class);
    $db = $resource->getConnection();

    // The name is the module's own (analytics/integration_name in its config.xml), and unique in the table. The
    // module makes it as an admin does (set-up type 0), so what it may read decides whether it is really Magento's.
    $integrations = $objects->get(IntegrationServiceInterface::class);
    $integration = $integrations->findByName('Magento Analytics user');
    if ($integration->getId()) {
        $id = (int) $integration->getId();
        $allowed = $db->fetchCol(
            $db->select()
                ->from(['role' => $resource->getTableName('authorization_role')], [])
                ->join(
                    ['rule' => $resource->getTableName('authorization_rule')],
                    'rule.role_id = role.role_id',
                    ['resource_id']
                )
                ->where('role.user_type = ?', \Magento\Authorization\Model\UserContextInterface::USER_TYPE_INTEGRATION)
                ->where('role.user_id = ?', $id)
                ->where('rule.permission = ?', 'allow')
        );
        // Core adds Magento_Backend::admin, the bare entry to the admin, to every role it saves (Rules::saveRel).
        $others = array_filter(
            $allowed,
            fn ($name) => $name !== 'Magento_Backend::admin' && !str_starts_with((string) $name, 'Magento_Analytics::')
        );
        if ((int) $integration->getSetupType() !== Integration::TYPE_MANUAL
            || (string) $integration->getEndpoint() !== ''
            || $others !== []
        ) {
            $done[] = 'kept: the integration "Magento Analytics user" is not as Magento makes it; check it in the admin';
        } else {
            $consumer = (int) $integration->getConsumerId();
            $db->beginTransaction();
            try {
                $integrations->delete($id); // and its role, by core's own plugin
                if ($consumer > 0) {
                    $objects->get(OauthServiceInterface::class)->deleteConsumer($consumer); // and its token
                }
                $db->commit();
            } catch (\Throwable $e) {
                $db->rollBack();
                throw $e;
            }
            $done[] = 'removed its integration "Magento Analytics user", with the consumer and the token';
        }
    }

    $jobs = ['analytics_subscribe', 'analytics_update', 'analytics_collect_data'];
    $rows = [
        'setting(s)' => ['core_config_data', 'path', [
            'analytics/subscription/enabled',
            'analytics/general/token',
            'analytics/general/vertical',
            'analytics/general/collection_time',
            // The group is "analytics" in 2.4.9 and was "default" before.
            ...array_map(fn ($job) => "crontab/analytics/jobs/$job/schedule/cron_expr", $jobs),
            ...array_map(fn ($job) => "crontab/default/jobs/$job/schedule/cron_expr", $jobs),
        ]],
        'flag(s)' => ['flag', 'flag_code', [
            'analytics_file_info',
            'analytics_link_attempts_reverse_counter',
            'analytics_link_subscription_update_reverse_counter',
            'analytics_previous_base_url',
        ]],
        'scheduled cron job(s)' => ['cron_schedule', 'job_code', $jobs],
    ];
    foreach ($rows as $what => [$table, $column, $values]) {
        $count = $db->delete($resource->getTableName($table), ["$column IN (?)" => $values]);
        if ($count > 0) {
            $done[] = "removed $count $what";
        }
    }

    // media/analytics/<hash>/data.tgz: the encrypted export that Adobe's service fetched.
    $media = $objects->get(Filesystem::class)->getDirectoryWrite(DirectoryList::MEDIA);
    if ($media->isDirectory('analytics')) {
        $files = array_filter($media->readRecursively('analytics'), fn ($path) => $media->isFile($path));
        $foreign = array_filter($files, fn ($path) => basename($path) !== 'data.tgz');
        if ($foreign === []) {
            $media->delete('analytics');
            $done[] = 'removed the folder media/analytics (' . count($files) . ' export file(s))';
        } else {
            $done[] = 'kept: media/analytics holds files that are not its exports; check it on the server';
        }
    }
    return $done;
}

if (PHP_SAPI !== 'cli' || realpath((string) ($_SERVER['SCRIPT_FILENAME'] ?? '')) !== __FILE__) {
    return; // loaded by its test
}

require dirname(__DIR__, 2) . '/app/bootstrap.php';
try {
    $done = shubo_remove_magento_analytics(Bootstrap::create(BP, $_SERVER)->getObjectManager());
    echo $done === [] ? "Nothing left of Magento Analytics\n" : 'Magento Analytics: ' . implode("\nMagento Analytics: ", $done) . "\n";
} catch (\Throwable $e) {
    // The class only: a database error's message can hold the row's values.
    fwrite(STDERR, 'error: what Magento Analytics left could not be removed (' . get_class($e) . ")\n");
    exit(1);
}
