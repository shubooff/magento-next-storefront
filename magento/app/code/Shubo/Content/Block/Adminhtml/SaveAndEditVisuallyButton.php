<?php
declare(strict_types=1);

namespace Shubo\Content\Block\Adminhtml;

use Magento\Framework\App\RequestInterface;
use Magento\Framework\AuthorizationInterface;
use Magento\Framework\View\Element\UiComponent\Control\ButtonProviderInterface;
use Shubo\Content\Model\Action;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Plugin\Adminhtml\SaveAndEditVisually;

/**
 * "Save and edit visually" on a new page's or block's form, for an admin with `…_edit` (spec 04, section 3.6): it
 * submits the form as core's Save does, with a flag that `Plugin/Adminhtml/SaveAndEditVisually.php` reads.
 */
abstract class SaveAndEditVisuallyButton implements ButtonProviderInterface
{
    public function __construct(
        private readonly RequestInterface $request,
        private readonly AuthorizationInterface $authorization
    ) {
    }

    abstract protected function type(): EntityType;

    abstract protected function idParam(): string;

    /** The form's UI component name, e.g. `cms_page_form`. */
    abstract protected function form(): string;

    public function getButtonData(): array
    {
        if ((int) $this->request->getParam($this->idParam()) > 0
            || !$this->authorization->isAllowed($this->type()->resource(Action::Edit))) {
            return [];
        }
        return [
            'label' => __('Save and edit visually'),
            'class' => 'action-secondary shubo-save-edit-visually',
            // Empty, as core's adapter-driven buttons have it: without it the button goes to a default URL.
            'on_click' => '',
            'data_attribute' => [
                'mage-init' => [
                    'buttonAdapter' => [
                        'actions' => [[
                            'targetName' => $this->form() . '.' . $this->form(),
                            'actionName' => 'save',
                            'params' => [true, [SaveAndEditVisually::PARAM => '1']],
                        ]],
                    ],
                ],
            ],
            'sort_order' => 85,
        ];
    }
}
