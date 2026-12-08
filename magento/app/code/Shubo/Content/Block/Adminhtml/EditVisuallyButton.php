<?php
declare(strict_types=1);

namespace Shubo\Content\Block\Adminhtml;

use Magento\Backend\Model\UrlInterface;
use Magento\Framework\App\RequestInterface;
use Magento\Framework\AuthorizationInterface;
use Magento\Framework\Escaper;
use Magento\Ui\Component\Control\Container;
use Magento\Framework\View\Element\UiComponent\Control\ButtonProviderInterface;
use Shubo\Content\Model\Action;
use Shubo\Content\Model\Admin\EntryLink;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Plugin\Adminhtml\SaveAndEditVisually;

/**
 * "Edit visually" on a saved CMS page's or block's form, for an admin with `…_edit` (spec 04, section 3.5). It
 * opens the launch controller in a new tab; for content shown in several store views it is a dropdown of them, and
 * the button itself opens the dropdown.
 */
abstract class EditVisuallyButton implements ButtonProviderInterface
{
    public function __construct(
        private readonly RequestInterface $request,
        private readonly AuthorizationInterface $authorization,
        private readonly UrlInterface $urlBuilder,
        private readonly EntryLink $entryLink,
        private readonly Escaper $escaper
    ) {
    }

    abstract protected function type(): EntityType;

    /** The form's request parameter holding the entity's ID. */
    abstract protected function idParam(): string;

    public function getButtonData(): array
    {
        $id = (int) $this->request->getParam($this->idParam());
        if ($id <= 0 || !$this->authorization->isAllowed($this->type()->resource(Action::Edit))) {
            return [];
        }
        $stores = $this->entryLink->storeViews($this->type(), $id);
        if ($stores === []) {
            return [];
        }
        $button = [
            'label' => __('Edit visually'),
            'class' => 'action-secondary shubo-edit-visually',
            'on_click' => $this->open($id, (int) array_key_first($stores)),
            'sort_order' => 15,
        ];
        if (count($stores) === 1) {
            return $button;
        }
        $options = [];
        foreach ($stores as $storeId => $store) {
            $options[] = [
                // `id`, not `id_hard`: the option's click handler is bound to the `id`-based element ID.
                'id' => 'shubo_edit_visually_store_' . $storeId,
                'label' => $store->getName(),
                'onclick' => $this->open($id, (int) $storeId),
            ];
        }
        // A split button's main button takes no click handler; it opens the list of store views instead. After
        // "Save and edit visually" (spec 04, section 3.6) the list opens by itself.
        unset($button['on_click']);
        $init = ['dropdown' => new \stdClass()];
        if ($this->request->getParam(SaveAndEditVisually::STORE_LIST_PARAM)) {
            $init['Shubo_Content/js/open-on-load'] = new \stdClass();
        }
        return $button + [
            'data_attribute' => ['mage-init' => $init, 'toggle' => 'dropdown'],
            'class_name' => Container::SPLIT_BUTTON,
            'options' => $options,
            'dropdown_button_aria_label' => __('Edit visually in a store view'),
        ];
    }

    private function open(int $id, int $storeId): string
    {
        $url = $this->urlBuilder->getUrl(
            'shubo_content/editor/launch',
            ['type' => $this->type()->urlName(), 'id' => $id, 'store' => $storeId]
        );
        return sprintf("window.open('%s', '_blank', 'noopener');", $this->escaper->escapeJs($url));
    }
}
