<?php
declare(strict_types=1);

namespace Shubo\Content\Ui\Component\Listing\Column;

use Magento\Backend\Model\UrlInterface;
use Magento\Framework\AuthorizationInterface;
use Magento\Framework\Escaper;
use Magento\Framework\View\Element\UiComponent\ContextInterface;
use Magento\Framework\View\Element\UiComponentFactory;
use Magento\Store\Api\Data\StoreInterface;
use Magento\Ui\Component\Listing\Columns\Column;
use Shubo\Content\Model\Action;
use Shubo\Content\Model\Admin\EntryLink;
use Shubo\Content\Model\ContentStatus;
use Shubo\Content\Model\EntityType;

/**
 * The row actions of the Pages and Blocks lists (spec 04, section 3.6), in this order: Edit visually (one per store
 * view when the entity is in several), Settings (core's form), View on shop (pages; one per store view), Convert to
 * visual (only on *HTML*), Delete. The store views of the whole page of rows are read in one query.
 */
abstract class ContentActions extends Column
{
    public function __construct(
        ContextInterface $context,
        UiComponentFactory $uiComponentFactory,
        protected readonly UrlInterface $urlBuilder,
        protected readonly AuthorizationInterface $authorization,
        protected readonly EntryLink $entryLink,
        protected readonly Escaper $escaper,
        array $components = [],
        array $data = []
    ) {
        parent::__construct($context, $uiComponentFactory, $components, $data);
    }

    abstract protected function type(): EntityType;

    /** The core route of the entity's form and delete action, e.g. `cms/page`. */
    abstract protected function coreRoute(): string;

    /**
     * The "View on shop" link of an entity in a store view, or null.
     *
     * @param array<string, mixed> $item
     */
    abstract protected function viewUrl(array $item, StoreInterface $store): ?string;

    public function prepareDataSource(array $dataSource)
    {
        $items = $dataSource['data']['items'] ?? [];
        $idField = $this->type() === EntityType::Page ? 'page_id' : 'block_id';
        $storeViews = $this->entryLink->storeViewsOf(
            $this->type(),
            array_map(static fn (array $item): int => (int) $item[$idField], $items)
        );
        $canEdit = $this->authorization->isAllowed($this->type()->resource(Action::Edit));
        $name = (string) $this->getData('name');
        foreach ($items as $index => $item) {
            $id = (int) $item[$idField];
            $stores = $storeViews[$id] ?? [];
            $several = count($stores) > 1;
            $actions = [];
            if ($canEdit) {
                foreach ($stores as $storeId => $store) {
                    $actions['edit_visually_' . $storeId] = [
                        'href' => $this->urlBuilder->getUrl(
                            'shubo_content/editor/launch',
                            ['type' => $this->type()->urlName(), 'id' => $id, 'store' => $storeId]
                        ),
                        'label' => $several ? __('Edit visually: %1', $store->getName()) : __('Edit visually'),
                        'target' => '_blank',
                    ];
                }
            }
            $actions['settings'] = [
                'href' => $this->urlBuilder->getUrl($this->coreRoute() . '/edit', [$idField => $id]),
                'label' => __('Settings'),
            ];
            foreach ($stores as $storeId => $store) {
                $url = $this->viewUrl($item, $store);
                if ($url !== null) {
                    $actions['view_' . $storeId] = [
                        'href' => $url,
                        'label' => $several ? __('View on shop: %1', $store->getName()) : __('View on shop'),
                        'target' => '_blank',
                    ];
                }
            }
            $title = $this->escaper->escapeHtml((string) ($item['title'] ?? ''));
            if ($canEdit && ($item['content_status'] ?? null) === ContentStatus::HTML) {
                $actions['convert'] = [
                    'href' => $this->urlBuilder->getUrl(
                        'shubo_content/convert/index',
                        ['type' => $this->type()->urlName(), 'id' => $id]
                    ),
                    'label' => __('Convert to visual'),
                    'confirm' => [
                        'title' => __('Convert %1 to visual', $title),
                        'message' => __(
                            'This makes an unpublished draft of blocks from the HTML and lists what it could not carry over. The shop shows it once the draft is published.'
                        ),
                    ],
                    'post' => true,
                ];
            }
            $actions['delete'] = [
                'href' => $this->urlBuilder->getUrl($this->coreRoute() . '/delete', [$idField => $id]),
                'label' => __('Delete'),
                'confirm' => [
                    'title' => __('Delete %1', $title),
                    'message' => __('Are you sure you want to delete a %1 record?', $title),
                ],
                'post' => true,
            ];
            $dataSource['data']['items'][$index][$name] = $actions;
        }
        return $dataSource;
    }
}
