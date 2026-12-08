<?php
declare(strict_types=1);

namespace Shubo\Content\Block\Adminhtml;

use Magento\Backend\Model\UrlInterface;
use Magento\Framework\App\RequestInterface;
use Magento\Framework\AuthorizationInterface;
use Magento\Framework\Escaper;
use Magento\Framework\View\Element\UiComponent\Control\ButtonProviderInterface;
use Shubo\Content\Model\Action;
use Shubo\Content\Model\ContentStatus;
use Shubo\Content\Model\EntityType;

/**
 * "Convert to visual" on the settings form of an *HTML – not shown* page or block, for an admin with `…_edit` (spec
 * 04, section 3.6): it posts to the Convert controller, which returns to this form.
 */
abstract class ConvertToVisualButton implements ButtonProviderInterface
{
    public function __construct(
        private readonly RequestInterface $request,
        private readonly AuthorizationInterface $authorization,
        private readonly UrlInterface $urlBuilder,
        private readonly ContentStatus $status,
        private readonly Escaper $escaper
    ) {
    }

    abstract protected function type(): EntityType;

    abstract protected function idParam(): string;

    public function getButtonData(): array
    {
        $id = (int) $this->request->getParam($this->idParam());
        if ($id <= 0 || !$this->authorization->isAllowed($this->type()->resource(Action::Edit))
            || $this->status->forEntity($this->type(), $id, $this->status->content($this->type(), $id)) !== ContentStatus::HTML) {
            return [];
        }
        $url = $this->urlBuilder->getUrl(
            'shubo_content/convert/index',
            ['type' => $this->type()->urlName(), 'id' => $id, 'back' => 'form']
        );
        $message = __(
            'This makes an unpublished draft of blocks from the HTML and lists what it could not carry over. The shop shows it once the draft is published.'
        );
        return [
            'label' => __('Convert to visual'),
            'class' => 'action-secondary shubo-convert-to-visual',
            'on_click' => sprintf(
                "deleteConfirm('%s', '%s', {\"data\": {}})",
                $this->escaper->escapeJs($this->escaper->escapeHtml((string) $message)),
                $this->escaper->escapeJs($url)
            ),
            'sort_order' => 16,
        ];
    }
}
