<?php
declare(strict_types=1);

namespace Shubo\Content\Controller\Adminhtml\Editor;

use Magento\Backend\App\Action;
use Magento\Backend\App\Action\Context;
use Magento\Framework\App\Action\HttpGetActionInterface;
use Magento\Framework\Controller\ResultFactory;
use Magento\Framework\Controller\ResultInterface;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Exception\NoSuchEntityException;
use Shubo\Content\Model\Action as ContentAction;
use Shubo\Content\Model\Admin\EntryLink;
use Shubo\Content\Model\EntityType;

/**
 * "Edit visually": the admin's session and `…_edit` permission, then a redirect to the storefront's
 * `/editor/enter` with a one-time entry code (spec 04, section 5, step 1). The admin URL's secret key protects it
 * from cross-site requests.
 */
class Launch extends Action implements HttpGetActionInterface
{
    public function __construct(Context $context, private readonly EntryLink $entryLink)
    {
        parent::__construct($context);
    }

    protected function _isAllowed(): bool
    {
        $type = $this->type();
        return $type !== null && $this->_authorization->isAllowed($type->resource(ContentAction::Edit));
    }

    public function execute(): ResultInterface
    {
        $type = $this->type();
        $id = (int) $this->getRequest()->getParam('id');
        $store = $this->getRequest()->getParam('store');
        try {
            $url = $this->entryLink->create(
                $this->_auth->getUser(),
                $type,
                $id,
                $store === null || $store === '' ? null : (int) $store
            );
        } catch (NoSuchEntityException|LocalizedException $e) {
            $this->messageManager->addErrorMessage($e->getMessage());
            $back = $this->resultFactory->create(ResultFactory::TYPE_REDIRECT);
            return $type === EntityType::Page
                ? $back->setPath('cms/page/edit', ['page_id' => $id])
                : $back->setPath('cms/block/edit', ['block_id' => $id]);
        }
        $redirect = $this->resultFactory->create(ResultFactory::TYPE_REDIRECT);
        $redirect->setHeader('Cache-Control', 'no-store', true);
        return $redirect->setUrl($url);
    }

    private function type(): ?EntityType
    {
        try {
            return EntityType::fromUrl((string) $this->getRequest()->getParam('type'));
        } catch (NoSuchEntityException) {
            return null;
        }
    }
}
