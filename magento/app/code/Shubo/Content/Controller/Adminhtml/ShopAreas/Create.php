<?php
declare(strict_types=1);

namespace Shubo\Content\Controller\Adminhtml\ShopAreas;

use Magento\Backend\App\Action;
use Magento\Backend\App\Action\Context;
use Magento\Framework\App\Action\HttpPostActionInterface;
use Magento\Framework\Controller\ResultFactory;
use Magento\Framework\Controller\ResultInterface;
use Magento\Framework\Exception\LocalizedException;
use Shubo\Content\Model\ShopAreas;

/** Creates a shop area's missing block in a store view (a POST with the form key; spec 04, section 3.6). */
class Create extends Action implements HttpPostActionInterface
{
    public const ADMIN_RESOURCE = 'Magento_Cms::block';

    public function __construct(Context $context, private readonly ShopAreas $areas)
    {
        parent::__construct($context);
    }

    public function execute(): ResultInterface
    {
        $identifier = (string) $this->getRequest()->getParam('identifier');
        try {
            $id = $this->areas->create($identifier, (int) $this->getRequest()->getParam('store'));
            $this->messageManager->addSuccessMessage(__(
                'The block for "%1" is made (ID %2). It shows nothing until its content is published: use "Edit visually".',
                ShopAreas::SLOTS[$identifier],
                $id
            ));
        } catch (LocalizedException $e) {
            $this->messageManager->addErrorMessage($e->getMessage());
        }
        return $this->resultFactory->create(ResultFactory::TYPE_REDIRECT)->setPath('*/*/index');
    }
}
