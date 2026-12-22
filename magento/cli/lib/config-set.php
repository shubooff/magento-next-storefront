<?php
/**
 * `bin/magento config:set <path> <value>` with the value taken from the environment variable VALUE.
 *
 * Run by cli/setup in the php container for Stripe's keys (#64, D-222): php cli/lib/config-set.php <path>
 * A process's arguments can be read by every user of the host, its environment only by its own user and root.
 */
declare(strict_types=1);

use Magento\Framework\Console\Cli;
use Symfony\Component\Console\Input\ArrayInput;

$value = getenv('VALUE');
if (PHP_SAPI !== 'cli' || $argc !== 2 || $value === false) {
    exit(1);
}

require dirname(__DIR__, 2) . '/app/bootstrap.php';

$cli = new Cli('Magento CLI');
$cli->setAutoExit(false);
exit($cli->run(new ArrayInput(['command' => 'config:set', 'path' => $argv[1], 'value' => $value])));
