<?php
/**
 * Asks Magento's GraphQL for a page's address once, so that a visitor never waits for its caches to be built (#706, D-236).
 *
 * Magento writes its cache entries for two hours, however often they are used. The first request after that builds them
 * again, and on a small server that takes longer than the storefront waits. Varnish's probe rebuilds only what
 * health_check.php needs. The cron container of a server runs this every 15 seconds (compose.staging.yaml,
 * compose.production.yaml, through docker/php/cron.sh), so it is this request that meets the expiry.
 *
 * It asks `web` directly, past edge and Varnish, by POST, which nothing caches. It reads, and changes nothing. It prints a
 * line only when it fails, once in an outage.
 */
declare(strict_types=1);

const ENDPOINT = 'http://web:8080/graphql';
const TIMEOUT_SECONDS = 60;

/** @return array<string, mixed>|null the answer's data, null when there is none or it has errors */
function ask(string $query, array $variables = [], string $store = ''): ?array
{
    $request = curl_init(ENDPOINT);
    curl_setopt_array($request, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode(['query' => $query, 'variables' => (object) $variables], JSON_THROW_ON_ERROR),
        CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $store === '' ? [] : ["Store: $store"]),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => TIMEOUT_SECONDS,
    ]);
    $body = curl_exec($request);
    if (!is_string($body) || curl_getinfo($request, CURLINFO_RESPONSE_CODE) !== 200) {
        return null;
    }
    // A fault inside Magento is a 200 too, with `errors` beside the data.
    $answer = json_decode($body, true);
    return is_array($answer['data'] ?? null) && empty($answer['errors']) ? $answer['data'] : null;
}

/** The store views of the default website, each with the address of one product and one category. */
function warm(): bool
{
    $stores = ask('{ availableStores { store_code } }')['availableStores'] ?? null;
    if (!is_array($stores) || $stores === []) {
        return false;
    }
    $answered = true;
    foreach (array_column($stores, 'store_code') as $store) {
        $found = ask(
            '{ products(filter: {}, pageSize: 1) { items { url_key } } categories(filters: {}, pageSize: 5) { items { url_path } } }',
            store: $store
        );
        $answered = $answered && $found !== null;
        $paths = array_filter([
            $found['products']['items'][0]['url_key'] ?? null,
            array_values(array_filter(array_column($found['categories']['items'] ?? [], 'url_path')))[0] ?? null,
        ]);
        foreach ($paths as $path) {
            // As the storefront's proxy asks for an address (storefront/lib/catalog/request.ts).
            $route = ask(
                'query WarmUp($url: String!) { route(url: $url) { __typename type relative_url redirect_code'
                . ' ... on ProductInterface { uid sku url_key } ... on CategoryTree { uid url_key url_path }'
                . ' ... on CmsPage { identifier page_id } } }',
                ['url' => $path],
                $store
            );
            $answered = $answered && isset($route['route']);
        }
    }
    return $answered;
}

// Said once in an outage, not every 15 seconds of it.
$failed = sys_get_temp_dir() . '/warm-up-failed';
if (warm()) {
    @unlink($failed);
} elseif (!is_file($failed)) {
    touch($failed);
    echo gmdate('c') . " warm-up: Magento did not answer for a page's address\n";
}
