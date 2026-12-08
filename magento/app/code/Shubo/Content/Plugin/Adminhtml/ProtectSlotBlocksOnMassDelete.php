<?php
declare(strict_types=1);

namespace Shubo\Content\Plugin\Adminhtml;

use Magento\Backend\Model\View\Result\RedirectFactory;
use Magento\Cms\Controller\Adminhtml\Block\MassDelete;
use Magento\Cms\Model\ResourceModel\Block\CollectionFactory;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Message\ManagerInterface;
use Magento\Ui\Component\MassAction\Filter;
use Shubo\Content\Model\ShopAreas;

/**
 * The Blocks list's mass delete checks the ticked blocks together before deleting any (spec 04, section 3.6): when
 * they would leave a shop area of some store view without a block, nothing is deleted and the admin says why. Core's
 * mass delete has no error handling of its own, so a refusal from `Observer/ProtectSlotBlock.php` midway would
 * otherwise end the request with some blocks already deleted.
 */
class ProtectSlotBlocksOnMassDelete
{
    public function __construct(
        private readonly Filter $filter,
        private readonly CollectionFactory $collectionFactory,
        private readonly ShopAreas $areas,
        private readonly ManagerInterface $messages,
        private readonly RedirectFactory $redirectFactory
    ) {
    }

    public function aroundExecute(MassDelete $subject, callable $proceed)
    {
        try {
            $ids = $this->filter->getCollection($this->collectionFactory->create())->getAllIds();
        } catch (LocalizedException) {
            return $proceed();
        }
        $refusal = $this->areas->deletionRefusal($ids);
        if ($refusal === null) {
            return $proceed();
        }
        $this->messages->addErrorMessage(__('Nothing was deleted. %1', $refusal));
        return $this->redirectFactory->create()->setPath('cms/block/index');
    }
}
