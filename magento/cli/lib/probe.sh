# TEMPORARY (#459): what the module writes, read on the runner; removed before the pull request's last head.
probe_source() {
    info "PROBE source"
    php_exec sh -c 'cd vendor/magento
        cat module-analytics/etc/config.xml module-analytics/etc/crontab.xml module-analytics/etc/module.xml | grep -v "^ \*"
        grep -rnE "_CODE *=|_PATH *=|PATH *=|flagCode|integration_name|setup_type|SubdirectoryPath|archiveName|cron_expr" module-analytics --include=*.php --exclude-dir=Test
        sed -n "/class /,\$p" module-analytics/Model/IntegrationManager.php
        ls module-analytics/Setup/Patch/Data module-analytics/etc module-analytics/etc/adminhtml
        for f in module-analytics/Setup/Patch/Data/*.php; do sed -n "/function apply/,/^    }/p" $f; done
        ls -d module-*analytics*
        for m in module-*analytics*; do ls $m/etc/db_schema.xml 2>/dev/null; done
        grep -rlE "Magento.Analytics.|Magento_Analytics|Magento_(Catalog|Customer|Quote|Review|Sales|Wishlist|PageBuilder|CmsPageBuilder|CatalogPageBuilder)Analytics" . ../stripe ../shubo --include=*.php --include=*.xml --include=*.phtml --include=*.js --include=*.json 2>/dev/null | grep -vE "^\./module-[a-z-]*analytics/|/Test/|i18n" | head -40
        echo "--- admin analytics"; cat module-admin-analytics/etc/config.xml | tail -20; find module-admin-analytics -name "*.phtml" -o -name "Metadata.php" -o -name "*.xml" | grep -v Test
        cat module-admin-analytics/view/adminhtml/templates/tracking.phtml; sed -n "/class /,\$p" module-admin-analytics/ViewModel/Metadata.php
        echo "--- integration"; sed -n "/function delete/,/^    }/p" module-integration/Model/IntegrationService.php module-integration/Model/Plugin/Integration.php
        grep -n "function deleteConsumer" -A25 module-integration/Model/OauthService.php'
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
            "SELECT r.role_id, r.user_type, r.user_id, u.permission, COUNT(*) n, GROUP_CONCAT(u.resource_id) ids FROM authorization_role r LEFT JOIN authorization_rule u ON u.role_id=r.role_id WHERE r.user_type=1 GROUP BY r.role_id, u.permission",
            "SELECT path FROM core_config_data WHERE path LIKE \"%analytics%\"",
            "SELECT flag_code FROM flag",
            "SELECT job_code, status, COUNT(*) n FROM cron_schedule WHERE job_code LIKE \"%analytics%\" GROUP BY job_code, status",
            "SELECT patch_name FROM patch_list WHERE patch_name LIKE \"%Analytics%\"",
            "SELECT module FROM setup_module WHERE module LIKE \"%Analytics\"",
        ] as $q) { echo "> ", substr($q, 0, 70), "\n"; foreach ($db->fetchAll($q) as $row) echo "  ", json_encode($row), "\n"; }'
    php_exec sh -c 'ls -R pub/media/analytics 2>/dev/null | sed -E "s/[0-9a-f]{20,}/<hash>/g" || true'
}
probe_rehearse() {
    [ -z "${PROBE_INNER:-}" ] || return 0
    info "PROBE rehearsal: a cold install and an update, in production mode"
    compose down >/dev/null 2>&1
    (PROBE_INNER=1 cli/production/rehearse) && echo "PROBE rehearsal passed" || echo "PROBE rehearsal FAILED"
    compose up -d --wait >/dev/null 2>&1 || true
}
