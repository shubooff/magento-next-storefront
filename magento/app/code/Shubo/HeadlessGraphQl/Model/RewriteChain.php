<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Model;

use Magento\UrlRewrite\Model\UrlFinderInterface;
use Magento\UrlRewrite\Service\V1\Data\UrlRewrite;
use Magento\UrlRewriteGraphQl\Model\Resolver\UrlRewrite\CustomUrlLocatorInterface;

/**
 * Walks rewrite chains the way core does, but stops after MAX_HOPS. Core's walks end only when the chain does, so two
 * custom rewrites pointing at each other never end and hold a PHP worker until max_execution_time: in the `route`
 * query (spec 02 section 6, measured in P0-7) and after saving a custom rewrite (measured in P1-6).
 */
class RewriteChain
{
    public const MAX_HOPS = 10;

    public function __construct(
        private readonly UrlFinderInterface $urlFinder,
        private readonly CustomUrlLocatorInterface $customUrlLocator,
    ) {
    }

    /**
     * Whether core's walk for this `route(url:)` argument would end within MAX_HOPS.
     */
    public function endsWithinLimit(string $url, int $storeId): bool
    {
        $path = self::path($url);
        $path = $this->customUrlLocator->locateUrl($path) ?: $path;
        $rewrite = $this->find(UrlRewrite::REQUEST_PATH, $path, $storeId)
            ?? $this->find(UrlRewrite::TARGET_PATH, $path, $storeId);
        if ($rewrite === null) {
            return true;
        }
        for ($hops = 0; $hops <= self::MAX_HOPS; $hops++) {
            $next = $this->find(UrlRewrite::REQUEST_PATH, (string) $rewrite->getTargetPath(), (int) $rewrite->getStoreId());
            if ($next === null || $next->getTargetPath() === $rewrite->getTargetPath()) {
                return true;
            }
            $rewrite = $next;
        }
        return false;
    }

    /**
     * Follows redirects from `$path` as core's UrlRewrite::cleanEntitiesCache() does (after saving or deleting a custom
     * rewrite): while a rewrite's target differs from its request path and it redirects. Core has no limit, so a loop
     * of redirects never ends and the save request hangs.
     *
     * @return array{ends: bool, rewrite: ?UrlRewrite} whether the walk ends within MAX_HOPS, and the rewrite it ends on
     */
    public function followRedirects(string $path, int $storeId): array
    {
        $rewrite = $this->find(UrlRewrite::REQUEST_PATH, $path, $storeId);
        for ($hops = 0; $hops <= self::MAX_HOPS; $hops++) {
            if ($rewrite === null
                || $rewrite->getTargetPath() === $rewrite->getRequestPath()
                || (int) $rewrite->getRedirectType() <= 0
            ) {
                return ['ends' => true, 'rewrite' => $rewrite];
            }
            $rewrite = $this->find(UrlRewrite::REQUEST_PATH, (string) $rewrite->getTargetPath(), (int) $rewrite->getStoreId());
        }
        return ['ends' => false, 'rewrite' => null];
    }

    public function redirectsEndWithinLimit(string $path, int $storeId): bool
    {
        return $this->followRedirects($path, $storeId)['ends'];
    }

    /**
     * The path part of the argument as core reads it: a leading slash is dropped, except from "/" itself.
     */
    public static function path(string $url): string
    {
        // phpcs:ignore Magento2.Functions.DiscouragedFunction
        $parts = parse_url($url);
        $path = is_array($parts) ? (string) ($parts['path'] ?? '') : $url;
        if ($path !== '/' && str_starts_with($path, '/')) {
            $path = ltrim($path, '/');
        }
        return $path;
    }

    private function find(string $field, string $value, int $storeId): ?UrlRewrite
    {
        return $this->urlFinder->findOneByData([$field => $value, UrlRewrite::STORE_ID => $storeId]);
    }
}
