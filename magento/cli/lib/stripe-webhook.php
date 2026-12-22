<?php
/**
 * Brings this Magento's webhook endpoint at Stripe to the storefront's address (#64, D-222; spec 06 section 6).
 *
 * Run by cli/setup in the php container: php cli/lib/stripe-webhook.php <storefront URL> <API URL>
 *
 * Stripe's module registers its endpoint at the API's address, where `edge` refuses it. Changing the endpoint's
 * URL through Stripe's API keeps its signing secret, which only the module holds. Endpoints an earlier database of
 * this same shop left at one of its two addresses are deleted: their secrets are lost with that database. No other
 * endpoint of the account is touched or named. Prints no ID, account or key: the staging deploy's log is public.
 *
 * Exit status: 0 done, 3 this Magento has no endpoint at Stripe yet, 1 anything else.
 */
declare(strict_types=1);

use Magento\Framework\App\Bootstrap;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\App\ResourceConnection;

if (PHP_SAPI !== 'cli' || $argc !== 3) {
    exit(1);
}
[, $storefront, $api] = $argv;
$target = $storefront . 'stripe/webhooks/';
$old = [$storefront . 'stripe/webhooks', $api . 'stripe/webhooks', $api . 'stripe/webhooks/'];

require dirname(__DIR__, 2) . '/app/bootstrap.php';
$objects = Bootstrap::create(BP, $_SERVER)->getObjectManager();

try {
    $config = $objects->get(ScopeConfigInterface::class);
    $mode = $config->getValue('payment/stripe_payments_basic/stripe_mode');
    $key = $config->getValue("payment/stripe_payments_basic/stripe_{$mode}_pk");
    $resource = $objects->get(ResourceConnection::class);
    $known = $resource->getConnection()->fetchCol(
        'SELECT webhook_id FROM ' . $resource->getTableName('stripe_webhooks') . ' WHERE publishable_key = ? ORDER BY id DESC',
        [$key]
    );

    $stripe = $objects->get('StripeIntegration\Payments\Model\Config')->getStripeClient();
    $endpoints = $stripe->webhookEndpoints->all(['limit' => 100]);
    if ($endpoints->has_more) {
        fwrite(STDERR, "error: the Stripe account has more than 100 webhook endpoints; none was changed.\n");
        exit(1);
    }
    $byId = [];
    foreach ($endpoints->data as $endpoint) {
        $byId[$endpoint->id] = $endpoint;
    }
    $mine = null;
    foreach ($known as $id) {
        if (isset($byId[$id])) {
            $mine = $byId[$id];
            break;
        }
    }
    if ($mine === null) {
        exit(3);
    }

    if ($mine->url !== $target || $mine->status !== 'enabled') {
        $stripe->webhookEndpoints->update($mine->id, ['url' => $target, 'disabled' => false]);
        echo "Stripe's webhook: moved to the storefront's address\n";
    } else {
        echo "Stripe's webhook: at the storefront's address\n";
    }
    $left = 0;
    foreach ($byId as $id => $endpoint) {
        if ($id !== $mine->id && in_array($endpoint->url, [$target, ...$old], true)) {
            $stripe->webhookEndpoints->delete($id);
            $left++;
        }
    }
    if ($left > 0) {
        echo "Stripe's webhook: $left endpoint(s) of an earlier installation of this shop deleted\n";
    }
} catch (\Throwable $e) {
    // The class and Stripe's error code only: a message can name the account or part of a key.
    $code = method_exists($e, 'getStripeCode') ? (string) $e->getStripeCode() : '';
    fwrite(STDERR, "error: Stripe's webhook could not be set up (" . get_class($e) . ($code === '' ? '' : ", $code") . ")\n");
    exit(1);
}
