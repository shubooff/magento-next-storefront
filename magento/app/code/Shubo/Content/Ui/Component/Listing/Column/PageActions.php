<?php
declare(strict_types=1);

namespace Shubo\Content\Ui\Component\Listing\Column;

use Magento\Backend\Model\UrlInterface;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\AuthorizationInterface;
use Magento\Framework\Escaper;
use Magento\Framework\View\Element\UiComponent\ContextInterface;
use Magento\Framework\View\Element\UiComponentFactory;
use Magento\Store\Api\Data\StoreInterface;
use Magento\Store\Model\ScopeInterface;
use Shubo\Content\Model\Admin\EntryLink;
use Shubo\Content\Model\EntityType;

/** The Pages list's row actions; "View on shop" is the page's URL on the store view's storefront. */
class PageActions extends ContentActions
{
    public function __construct(
        ContextInterface $context,
        UiComponentFactory $uiComponentFactory,
        UrlInterface $urlBuilder,
        AuthorizationInterface $authorization,
        EntryLink $entryLink,
        Escaper $escaper,
        private readonly ScopeConfigInterface $config,
        array $components = [],
        array $data = []
    ) {
        parent::__construct($context, $uiComponentFactory, $urlBuilder, $authorization, $entryLink, $escaper, $components, $data);
    }

    protected function type(): EntityType
    {
        return EntityType::Page;
    }

    protected function coreRoute(): string
    {
        return 'cms/page';
    }

    protected function viewUrl(array $item, StoreInterface $store): ?string
    {
        $base = $this->entryLink->storefrontUrl((int) $store->getId());
        $identifier = (string) ($item['identifier'] ?? '');
        if ($base === null || $identifier === '') {
            return null;
        }
        // `web/default/cms_home_page` holds the identifier, sometimes as "identifier|id".
        $home = explode('|', (string) $this->config->getValue('web/default/cms_home_page', ScopeInterface::SCOPE_STORE, $store->getId()))[0];
        return $identifier === $home ? $base : $base . ltrim($identifier, '/');
    }
}
