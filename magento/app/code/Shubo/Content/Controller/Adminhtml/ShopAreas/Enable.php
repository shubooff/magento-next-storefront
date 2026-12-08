<?php
declare(strict_types=1);

namespace Shubo\Content\Controller\Adminhtml\ShopAreas;

use Magento\Backend\App\Action;
use Magento\Backend\App\Action\Context;
use Magento\Cms\Api\BlockRepositoryInterface;
use Magento\Framework\App\Action\HttpPostActionInterface;
use Magento\Framework\Controller\ResultFactory;
use Magento\Framework\Controller\ResultInterface;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Exception\NoSuchEntityException;
use Shubo\Content\Model\ShopAreas;

/** Enables a disabled slot block (a POST with the form key; spec 04, section 3.6). */
class Enable extends Action implements HttpPostActionInterface
{
    public const ADMIN_RESOURCE = 'Magento_Cms::block';

    public function __construct(
        Context $context,
        private readonly BlockRepositoryInterface $blocks
    ) {
        parent::__construct($context);
    }

    public function execute(): ResultInterface
    {
        try {
            $block = $this->blocks->getById((int) $this->getRequest()->getParam('block'));
            if (!ShopAreas::isSlot((string) $block->getIdentifier())) {
                throw new LocalizedException(__('This block is not a shop area\'s block.'));
            }
            $block->setIsActive(true);
            $this->blocks->save($block);
            $this->messageManager->addSuccessMessage(__('The block "%1" is enabled.', $block->getTitle()));
        } catch (NoSuchEntityException|LocalizedException $e) {
            $this->messageManager->addErrorMessage($e->getMessage());
        }
        return $this->resultFactory->create(ResultFactory::TYPE_REDIRECT)->setPath('*/*/index');
    }
}
