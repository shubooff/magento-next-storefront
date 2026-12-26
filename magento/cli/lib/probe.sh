# TEMPORARY (#459): the module makes its integration itself, then cli/setup's script removes it.
probe_real() {
    cp app/etc/config.php /tmp/probe-config.php
    info "PROBE: modules on"
    compose stop cron varnish web >/dev/null 2>&1 || true
    sed -i -E "s/'(Magento_[A-Za-z]*Analytics)' => 0/'\1' => 1/" app/etc/config.php
    grep -c "Analytics' => 1" app/etc/config.php
    php_exec sh -c 'rm -rf generated/code generated/metadata'
    magento cache:flush >/dev/null || true
    magento module:status Magento_Analytics || true
    php_exec php -d memory_limit=-1 -r '
        require "app/bootstrap.php";
        $om = \Magento\Framework\App\Bootstrap::create(BP, $_SERVER)->getObjectManager();
        $om->get(\Magento\Framework\App\State::class)->setAreaCode("crontab");
        echo "PROBE token made: ", $om->get(\Magento\Analytics\Model\IntegrationManager::class)->generateToken() ? "yes" : "no", "\n";' || true
    php_exec sh -c "rm -rf generated/code generated/metadata"
    cat /tmp/probe-config.php >app/etc/config.php
    magento cache:flush >/dev/null || true
    probe_rows "made by the module" || true
    php_exec php -d memory_limit=-1 cli/lib/analytics-remove.php || true
    probe_rows "after removal" || true
    echo "PROBE second run: $(php_exec php cli/lib/analytics-remove.php)"
    die "PROBE done, on purpose"
}
probe_rows() {
    info "PROBE rows ($1): names only"
    php_exec php -r '
        require "app/bootstrap.php";
        $r = \Magento\Framework\App\Bootstrap::create(BP, $_SERVER)->getObjectManager()->get(\Magento\Framework\App\ResourceConnection::class);
        $db = $r->getConnection();
        foreach ([
            "SELECT integration_id, name, setup_type, status, endpoint IS NULL OR endpoint=\"\" AS no_endpoint, consumer_id IS NOT NULL AS consumer FROM integration",
            "SELECT consumer_id, type, revoked, authorized FROM oauth_token WHERE consumer_id IS NOT NULL",
            "SELECT r.role_id, r.user_type, r.user_id, u.permission, COUNT(*) n, IF(u.permission=\"allow\", GROUP_CONCAT(u.resource_id), \"\") ids FROM authorization_role r LEFT JOIN authorization_rule u ON u.role_id=r.role_id WHERE r.user_type=1 GROUP BY r.role_id, u.permission",
            "SELECT path FROM core_config_data WHERE path LIKE \"%analytics%\"",
            "SELECT flag_code FROM flag",
            "SELECT job_code, status, COUNT(*) n FROM cron_schedule WHERE job_code LIKE \"%analytics%\" GROUP BY job_code, status",
            "SELECT patch_name FROM patch_list WHERE patch_name LIKE \"%Analytics%\"",
            "SELECT module FROM setup_module WHERE module LIKE \"%Analytics\"",
        ] as $q) { echo "> ", substr($q, 0, 70), "\n"; foreach ($db->fetchAll($q) as $row) echo "  ", json_encode($row), "\n"; }'
    php_exec sh -c 'ls -R pub/media/analytics 2>/dev/null | sed -E "s/[0-9a-f]{20,}/<hash>/g" || true'
}
