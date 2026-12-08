<?php
declare(strict_types=1);

namespace Shubo\Content\Controller\Adminhtml\ShopAreas;

use Magento\Backend\App\Action;
use Magento\Framework\App\Action\HttpGetActionInterface;
use Magento\Framework\Controller\ResultFactory;
use Magento\Framework\Controller\ResultInterface;

/** Content › Storefront content › Shop areas (spec 04, section 3.6): the four global slots per store view. */
class Index extends Action implements HttpGetActionInterface
{
    public const ADMIN_RESOURCE = 'Magento_Cms::block';

    public function execute(): ResultInterface
    {
        $page = $this->resultFactory->create(ResultFactory::TYPE_PAGE);
        $page->setActiveMenu('Shubo_Content::shop_areas');
        $page->getConfig()->getTitle()->prepend(__('Shop areas'));
        return $page;
    }
}
