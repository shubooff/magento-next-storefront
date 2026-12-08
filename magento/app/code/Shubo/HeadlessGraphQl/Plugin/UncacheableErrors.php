<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Plugin;

use Magento\Framework\GraphQl\Query\QueryProcessor;
use Magento\GraphQlCache\Model\CacheableQuery;

/**
 * #234: a GraphQL answer that carries `errors[]` is never cached by the page cache (Varnish, or the built-in one).
 *
 * Magento marks a GET answer cacheable as soon as any resolver added cache tags, so a query whose other field
 * failed (a transient fault: a deploy, a cache flush, code generation mid-request) answered 200 with
 * "Internal server error" and partial data, and Varnish kept it for its full lifetime, until its tags were next
 * purged. With the query's cache validity cleared, Magento's own GraphQlCache plugin sends no-cache headers and
 * no X-Magento-Tags, which the VCL already passes. Every error counts, a no-such-entity one too: such an answer
 * is cheap, and an entity created later would carry no tag that purged the cached "missing" answer.
 */
class UncacheableErrors
{
    public function __construct(private readonly CacheableQuery $cacheableQuery)
    {
    }

    /**
     * @SuppressWarnings(PHPMD.UnusedFormalParameter)
     */
    public function afterProcess(QueryProcessor $subject, array $result): array
    {
        if (!empty($result['errors'])) {
            $this->cacheableQuery->setCacheValidity(false);
        }
        return $result;
    }
}
