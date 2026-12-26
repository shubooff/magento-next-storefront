$run = json_decode($argv[1], true);
$server = $_SERVER;
$server['MAGE_MODE'] = $run['mode'];
$out = ['id' => $run['id']];
$db = null;
$start = null;

$searches = static function (): int {
    $stats = json_decode((string) @file_get_contents('http://search:9200/_stats/search'), true);
    return (int) ($stats['_all']['primaries']['search']['query_total'] ?? 0);
};
$finish = static function (string $end) use (&$out, &$db, &$start, &$sqlBefore, &$searchBefore, $searches): void {
    static $done = false;
    if ($done) { return; }
    $done = true;
    $peak = memory_get_peak_usage(true);
    ini_set('memory_limit', '-1');
    $out['end'] = $end;
    $out['ms'] = $start === null ? null : (int) round((hrtime(true) - $start) / 1e6);
    $out['peakMb'] = (int) round($peak / 1048576);
    try {
        $out['sql'] = $db ? (int) $db->fetchRow("SHOW SESSION STATUS LIKE 'Questions'")['Value'] - $sqlBefore - 1 : null;
    } catch (\Throwable $e) {
        $out['sql'] = null;
    }
    $out['searches'] = $searches() - $searchBefore;
    fwrite(STDOUT, "\nRESULT " . json_encode($out) . "\n");
};
register_shutdown_function(static function () use ($finish): void {
    $error = error_get_last();
    $finish($error && str_contains($error['message'], 'Allowed memory size') ? 'memory exhausted' : 'died: ' . substr($error['message'] ?? '', 0, 200));
});
if (function_exists('pcntl_async_signals')) {
    pcntl_async_signals(true);
    pcntl_signal(SIGALRM, static function () use ($finish): void { $finish('stopped at the time limit'); exit; });
}

require 'app/bootstrap.php';
$om = \Magento\Framework\App\Bootstrap::create(BP, $server)->getObjectManager();
$om->get(\Magento\Framework\App\State::class)->setAreaCode('graphql');
$om->configure($om->get(\Magento\Framework\ObjectManager\ConfigLoaderInterface::class)->load('graphql'));
$db = $om->get(\Magento\Framework\App\ResourceConnection::class)->getConnection();
$ask = static function (string $query) use ($om): string {
    $request = $om->create(\Magento\Framework\App\Request\Http::class);
    $request->setPathInfo('/graphql');
    $request->setMethod('POST');
    $request->setContent(json_encode(['query' => $query]));
    $request->setHeaders($om->create(\Laminas\Http\Headers::class)->addHeaders(['Content-Type' => 'application/json']));
    return (string) $om->create(\Magento\GraphQl\Controller\GraphQl::class)->dispatch($request)->getContent();
};
$searchBefore = 0;
$sqlBefore = 0;
// The schema, the configuration and the resolvers' classes are loaded first, so only the document counts.
$ask('{ storeConfig { store_code } products(filter: { sku: { eq: "E2E-SIMPLE" } }) { items { sku } } }');
$out['mode'] = $om->get(\Magento\Framework\App\State::class)->getMode();
gc_collect_cycles();
$out['beforeMb'] = (int) round(memory_get_usage(true) / 1048576);
memory_reset_peak_usage();
$searchBefore = $searches();
$sqlBefore = (int) $db->fetchRow("SHOW SESSION STATUS LIKE 'Questions'")['Value'];
if (function_exists('pcntl_alarm')) { pcntl_alarm((int) $run['seconds']); }
$start = hrtime(true);
$answer = $ask($run['query']);
if (function_exists('pcntl_alarm')) { pcntl_alarm(0); }
$data = json_decode($answer, true);
$out['kb'] = (int) round(strlen($answer) / 1024);
$out['products'] = substr_count($answer, '"sku":');
$out['error'] = $data['errors'][0]['message'] ?? null;
unset($data, $answer);
$finish('answered');
