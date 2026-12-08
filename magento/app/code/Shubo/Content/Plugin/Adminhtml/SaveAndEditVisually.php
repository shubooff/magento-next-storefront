<?php
declare(strict_types=1);

namespace Shubo\Content\Plugin\Adminhtml;

use Magento\Backend\App\Action;
use Magento\Backend\Model\View\Result\RedirectFactory;
use Magento\Cms\Controller\Adminhtml\Page\Save as PageSave;
use Magento\Framework\App\RequestInterface;
use Magento\Framework\AuthorizationInterface;
use Shubo\Content\Model\Action as ContentAction;
use Shubo\Content\Model\Admin\EntryLink;
use Shubo\Content\Model\Admin\SavedEntities;
use Shubo\Content\Model\EntityType;

/**
 * "Save and edit visually" on a new page's or block's form (spec 04, section 3.6): after core's save, the editor
 * opens in the same tab (through the launch controller) when the entity is in one active store view; otherwise the
 * saved form comes back with its store view list open. A failed save keeps core's answer.
 */
class SaveAndEditVisually
{
    public const PARAM = 'shubo_edit_visually';
    public const STORE_LIST_PARAM = 'shubo_store_list';

    public function __construct(
        private readonly RequestInterface $request,
        private readonly SavedEntities $saved,
        private readonly EntryLink $entryLink,
        private readonly AuthorizationInterface $authorization,
        private readonly RedirectFactory $redirectFactory
    ) {
    }

    public function afterExecute(Action $subject, $result)
    {
        if (!$this->request->getParam(self::PARAM)) {
            return $result;
        }
        $type = $subject instanceof PageSave ? EntityType::Page : EntityType::Block;
        $id = $this->saved->last($type);
        if ($id === null || !$this->authorization->isAllowed($type->resource(ContentAction::Edit))) {
            return $result;
        }
        $stores = $this->entryLink->storeViews($type, $id);
        $redirect = $this->redirectFactory->create();
        if (count($stores) === 1) {
            return $redirect->setPath(
                'shubo_content/editor/launch',
                ['type' => $type->urlName(), 'id' => $id, 'store' => (int) array_key_first($stores)]
            );
        }
        return $type === EntityType::Page
            ? $redirect->setPath('cms/page/edit', ['page_id' => $id, self::STORE_LIST_PARAM => 1])
            : $redirect->setPath('cms/block/edit', ['block_id' => $id, self::STORE_LIST_PARAM => 1]);
    }
}
