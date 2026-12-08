<?php
declare(strict_types=1);

namespace Shubo\Content\Controller\Adminhtml;

use Magento\Backend\App\Action;
use Magento\Backend\App\Action\Context;
use Magento\Framework\App\Action\HttpPostActionInterface;
use Magento\Framework\Controller\ResultFactory;
use Magento\Framework\Controller\ResultInterface;
use Magento\Framework\Data\Collection\AbstractDb;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Ui\Component\MassAction\Filter;
use Shubo\Content\Model\Admin\ConvertMessages;
use Shubo\Content\Model\ContentStatus;
use Shubo\Content\Model\ConvertToVisual;
use Shubo\Content\Model\EntityType;

/**
 * The lists' mass action Convert to visual (spec 04, section 3.6): one draft for each ticked *HTML* row, nothing
 * published; the other rows are skipped and counted, and so are the rows Convert refuses, with the reason. At most
 * `LIMIT` rows are converted in one request, so a large selection stays within PHP's time limit; the rest are counted
 * and stay *HTML*, to be ticked again.
 */
abstract class AbstractMassConvert extends Action implements HttpPostActionInterface
{
    public const LIMIT = 50;

    public function __construct(
        Context $context,
        private readonly Filter $filter,
        private readonly ConvertToVisual $convert,
        private readonly ContentStatus $status
    ) {
        parent::__construct($context);
    }

    abstract protected function type(): EntityType;

    abstract protected function collection(): AbstractDb;

    public function execute(): ResultInterface
    {
        $type = $this->type();
        $redirect = $this->resultFactory->create(ResultFactory::TYPE_REDIRECT);
        $redirect->setPath($type === EntityType::Page ? 'cms/page/index' : 'cms/block/index');
        $converted = 0;
        $skipped = 0;
        $refused = [];
        $left = 0;
        try {
            $models = $this->filter->getCollection($this->collection());
        } catch (LocalizedException $e) {
            $this->messageManager->addErrorMessage($e->getMessage());
            return $redirect;
        }
        foreach ($models as $model) {
            $id = (int) $model->getId();
            $title = (string) $model->getTitle();
            if ($this->status->forEntity($type, $id, (string) $model->getData('content')) !== ContentStatus::HTML) {
                $skipped++;
                continue;
            }
            if ($converted + count($refused) >= static::LIMIT) {
                $left++;
                continue;
            }
            try {
                $result = $this->convert->convert($type, $id, $this->_auth->getUser());
                ConvertMessages::converted($this->messageManager, $result);
                $converted++;
            } catch (NoSuchEntityException|LocalizedException $e) {
                $refused[] = sprintf('"%s": %s', $title, rtrim($e->getMessage(), '.'));
            }
        }
        if ($converted === 0 && $refused === []) {
            $this->messageManager->addNoticeMessage(__('Nothing was converted: none of the ticked rows is HTML.'));
        }
        if ($skipped > 0) {
            $this->messageManager->addNoticeMessage(__('%1 ticked row(s) were skipped: they are not HTML.', $skipped));
        }
        if ($left > 0) {
            $this->messageManager->addNoticeMessage(__(
                '%1 more HTML row(s) were not converted: at most %2 are converted at a time. Tick them again to convert them.',
                $left,
                static::LIMIT
            ));
        }
        if ($refused !== []) {
            $this->messageManager->addErrorMessage(__(
                '%1 row(s) were refused: %2.',
                count($refused),
                implode('; ', $refused)
            ));
        }
        return $redirect;
    }
}
