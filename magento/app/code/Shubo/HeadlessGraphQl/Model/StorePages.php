<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Model;

use Magento\Cms\Helper\Page;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Store\Model\ScopeInterface;

/**
 * The store's configured home and 404 CMS pages. The values are "identifier" or "identifier|page_id".
 */
class StorePages
{
    private const NO_ROUTE_PAGE = 'web/default/cms_no_route';

    public function __construct(private readonly ScopeConfigInterface $scopeConfig)
    {
    }

    public function isHomePage(int $storeId, string $identifier, int $pageId): bool
    {
        return $this->matches(Page::XML_PATH_HOME_PAGE, $storeId, $identifier, $pageId);
    }

    public function isNoRoutePage(int $storeId, string $identifier, int $pageId): bool
    {
        return $this->matches(self::NO_ROUTE_PAGE, $storeId, $identifier, $pageId);
    }

    /**
     * The store's 404 page as configured: its identifier, and its page ID when the value names one.
     *
     * @return array{identifier: string, page_id: ?int}|null
     */
    public function noRoutePage(int $storeId): ?array
    {
        return $this->configured(self::NO_ROUTE_PAGE, $storeId);
    }

    /**
     * The store's home page as configured: its identifier, and its page ID when the value names one.
     *
     * @return array{identifier: string, page_id: ?int}|null
     */
    public function homePage(int $storeId): ?array
    {
        return $this->configured(Page::XML_PATH_HOME_PAGE, $storeId);
    }

    private function matches(string $path, int $storeId, string $identifier, int $pageId): bool
    {
        $page = $this->configured($path, $storeId);
        if ($page === null || $page['identifier'] !== $identifier) {
            return false;
        }
        return $page['page_id'] === null || $page['page_id'] === $pageId;
    }

    /**
     * @return array{identifier: string, page_id: ?int}|null
     */
    private function configured(string $path, int $storeId): ?array
    {
        $value = (string) $this->scopeConfig->getValue($path, ScopeInterface::SCOPE_STORE, $storeId);
        if ($value === '') {
            return null;
        }
        $parts = explode('|', $value, 2);
        $pageId = isset($parts[1]) && ctype_digit($parts[1]) ? (int) $parts[1] : null;
        return ['identifier' => $parts[0], 'page_id' => $pageId];
    }
}
