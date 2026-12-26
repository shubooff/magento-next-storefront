$db = null;
require 'app/bootstrap.php';
$om = \Magento\Framework\App\Bootstrap::create(BP, $_SERVER)->getObjectManager();
$om->get(\Magento\Framework\App\State::class)->setAreaCode('graphql');
$om->configure($om->get(\Magento\Framework\ObjectManager\ConfigLoaderInterface::class)->load('graphql'));
$db = $om->get(\Magento\Framework\App\ResourceConnection::class)->getConnection();
$config = $om->get(\Magento\Framework\App\Config\ScopeConfigInterface::class);
$facts = [
    'version' => $om->get(\Magento\Framework\App\ProductMetadataInterface::class)->getVersion(),
    'php' => PHP_VERSION, 'pcntl' => function_exists('pcntl_alarm'),
    'config graphql/validation' => $config->getValue('graphql/validation'),
    'config webapi/validation' => $config->getValue('webapi/validation'),
    'config graphql' => $config->getValue('graphql'),
    'products by type' => $db->fetchPairs('SELECT type_id, COUNT(*) FROM catalog_product_entity GROUP BY type_id'),
    'categories by products (id, count)' => $db->fetchPairs('SELECT category_id, COUNT(*) c FROM catalog_category_product_index_store1 GROUP BY category_id ORDER BY c DESC LIMIT 12'),
    'categories per product' => $db->fetchRow('SELECT AVG(c) average, MAX(c) most FROM (SELECT COUNT(*) c FROM catalog_category_product GROUP BY product_id) t'),
    'variants per configurable' => $db->fetchRow('SELECT AVG(c) average, MAX(c) most FROM (SELECT COUNT(*) c FROM catalog_product_super_link GROUP BY parent_id) t'),
];
$limiter = $om->get(\Magento\Framework\GraphQl\Query\QueryComplexityLimiter::class);
foreach ((new \ReflectionClass($limiter))->getProperties() as $property) {
    if ($property->isInitialized($limiter) && is_scalar($value = $property->getValue($limiter))) { $facts['limiter ' . $property->getName()] = $value; }
}
foreach ($facts as $name => $value) { echo json_encode((object) [$name => $value]), "\n"; }
// The few functions of core that decide what is refused.
$print = static function (string $class, string $method): void {
    try {
        $m = new \ReflectionMethod($class, $method);
        echo "\n--- $class::$method\n", implode('', array_slice(file($m->getFileName()), $m->getStartLine() - 1, min(60, $m->getEndLine() - $m->getStartLine() + 1)));
    } catch (\Throwable $e) { echo "\n--- $class::$method: ", $e->getMessage(), "\n"; }
};
$print(\Magento\Framework\GraphQl\Query\QueryProcessor::class, 'process');
$print(\Magento\Framework\GraphQl\Query\QueryComplexityLimiter::class, 'execute');
$print(\Magento\CatalogGraphQl\Model\Resolver\Category\Products::class, 'resolve');
$print(\Magento\CatalogGraphQl\Model\Resolver\Products::class, 'validateInput');
echo "\n--- where a page size limit is read or applied\n";
echo shell_exec('grep -rlE "maximum_page_size|maximum_alias_allowed|PageSizeValidator|SearchCriteriaValidator|input_limit_enabled|InputLimit" vendor/magento --include=*.php --include=*.xml | grep -v /Test/ | head -20 | tr "\\n" " "');
foreach (explode("\n", trim((string) shell_exec('grep -rlE "maximum_page_size|MAXIMUM_PAGE_SIZE" vendor/magento --include=*.php | grep -v /Test/ | head -6'))) as $file) {
    if ($file !== '') { echo "\n--- $file\n", implode('', array_filter(file($file), static fn ($line) => preg_match('/const|function|throw|if \(|return|maximum/i', $line))); }
}
echo shell_exec('grep -rnE "queryDepth|queryComplexity|PageSize|SearchCriteriaValidator" vendor/magento/*/etc vendor/magento/*/etc/graphql --include=di.xml | sort -u | head -20');
