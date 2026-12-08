<?php
declare(strict_types=1);

namespace Shubo\Content\Controller\Adminhtml\Convert;

use Magento\Backend\App\Action;
use Magento\Backend\App\Action\Context;
use Magento\Framework\App\Action\HttpPostActionInterface;
use Magento\Framework\Controller\ResultFactory;
use Magento\Framework\Controller\ResultInterface;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Exception\NoSuchEntityException;
use Shubo\Content\Model\Action as ContentAction;
use Shubo\Content\Model\Admin\ConvertMessages;
use Shubo\Content\Model\ConvertToVisual;
use Shubo\Content\Model\EntityType;

/**
 * Convert to visual on one row of the Pages or Blocks list (`shubo_content/convert/index/type/<type>/id/<id>`, a
 * POST with the form key): an unpublished draft and the list of what was not carried over (spec 04, section 3.6).
 */
class Index extends Action implements HttpPostActionInterface
{
    public function __construct(Context $context, private readonly ConvertToVisual $convert)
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
        $redirect = $this->resultFactory->create(ResultFactory::TYPE_REDIRECT);
        if ($this->getRequest()->getParam('back') === 'form') {
            // From the settings form's button: back to the form.
            $redirect->setPath($type === EntityType::Page ? 'cms/page/edit' : 'cms/block/edit', [
                $type === EntityType::Page ? 'page_id' : 'block_id' => $id,
            ]);
        } else {
            $redirect->setPath($type === EntityType::Page ? 'cms/page/index' : 'cms/block/index');
        }
        try {
            $result = $this->convert->convert($type, $id, $this->_auth->getUser());
            ConvertMessages::converted($this->messageManager, $result);
        } catch (NoSuchEntityException|LocalizedException $e) {
            $this->messageManager->addErrorMessage(__('Convert to visual was refused: %1', $e->getMessage()));
        }
        return $redirect;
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
