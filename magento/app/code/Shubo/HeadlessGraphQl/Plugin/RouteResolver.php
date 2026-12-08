<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Plugin;

use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Exception\GraphQlNoSuchEntityException;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
use Magento\UrlRewriteGraphQl\Model\Resolver\AbstractEntityUrl;
use Magento\UrlRewriteGraphQl\Model\Resolver\Route;
use Psr\Log\LoggerInterface;
use Shubo\HeadlessGraphQl\Model\RewriteChain;
use Shubo\HeadlessGraphQl\Model\StorePages;

/**
 * Around `route` and the deprecated `urlResolver` (spec 08 section 5):
 * - a rewrite chain longer than RewriteChain::MAX_HOPS (a loop) answers graphql-no-such-entity instead of never
 *   answering, for both;
 * - for `route`, the store's 404 CMS page answers null and the store's home CMS page answers a redirect to "",
 *   the site root, so neither is served at a second URL (spec 02 section 3).
 */
class RouteResolver
{
    public function __construct(
        private readonly RewriteChain $chain,
        private readonly StorePages $storePages,
        private readonly LoggerInterface $logger,
    ) {
    }

    /**
     * @param mixed $context
     * @return mixed
     */
    public function aroundResolve(
        AbstractEntityUrl $subject,
        callable $proceed,
        Field $field,
        $context,
        ResolveInfo $info,
        ?array $value = null,
        ?array $args = null
    ) {
        $url = $args['url'] ?? null;
        if (!is_string($url) || trim($url) === '') {
            return $proceed($field, $context, $info, $value, $args);
        }
        $storeId = (int) $context->getExtensionAttributes()->getStore()->getId();
        if (!$this->chain->endsWithinLimit($url, $storeId)) {
            $this->logger->warning('Shubo_HeadlessGraphQl: URL rewrite chain longer than the hop limit', [
                'url' => $url,
                'store_id' => $storeId,
                'max_hops' => RewriteChain::MAX_HOPS,
            ]);
            throw new GraphQlNoSuchEntityException(
                __('No such entity found with matching URL key: %url', ['url' => $url])
            );
        }

        $result = $proceed($field, $context, $info, $value, $args);
        if (!$subject instanceof Route || !is_array($result) || ($result['type'] ?? null) !== 'CMS_PAGE') {
            return $result;
        }
        $identifier = (string) ($result['identifier'] ?? '');
        $pageId = (int) ($result['page_id'] ?? 0);
        if ($this->storePages->isNoRoutePage($storeId, $identifier, $pageId)) {
            return null;
        }
        if (RewriteChain::path($url) !== '/' && $this->storePages->isHomePage($storeId, $identifier, $pageId)) {
            $result['relative_url'] = '';
            $result['redirect_code'] = ((int) ($result['redirect_code'] ?? 0)) ?: 301;
        }
        return $result;
    }
}
