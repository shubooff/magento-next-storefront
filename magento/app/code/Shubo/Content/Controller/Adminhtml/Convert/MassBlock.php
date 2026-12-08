<?php
declare(strict_types=1);

namespace Shubo\Content\Controller\Adminhtml\Convert;

use Magento\Backend\App\Action\Context;
use Magento\Cms\Model\ResourceModel\Block\CollectionFactory;
use Magento\Framework\Data\Collection\AbstractDb;
use Magento\Ui\Component\MassAction\Filter;
use Shubo\Content\Controller\Adminhtml\AbstractMassConvert;
use Shubo\Content\Model\ContentStatus;
use Shubo\Content\Model\ConvertToVisual;
use Shubo\Content\Model\EntityType;

/** Convert to visual on the ticked rows of the Blocks list (`shubo_content/convert/massBlock`). */
class MassBlock extends AbstractMassConvert
{
    public const ADMIN_RESOURCE = 'Shubo_Content::block_edit';

    public function __construct(
        Context $context,
        Filter $filter,
        ConvertToVisual $convert,
        ContentStatus $status,
        private readonly CollectionFactory $collectionFactory
    ) {
        parent::__construct($context, $filter, $convert, $status);
    }

    protected function type(): EntityType
    {
        return EntityType::Block;
    }

    protected function collection(): AbstractDb
    {
        return $this->collectionFactory->create();
    }
}
