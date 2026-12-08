<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Cms\Model\Block;
use Magento\Cms\Model\BlockFactory;
use Magento\Cms\Model\Page;
use Magento\Cms\Model\PageFactory;
use Magento\Cms\Model\ResourceModel\Block as BlockResource;
use Magento\Cms\Model\ResourceModel\Page as PageResource;
use Magento\Framework\Event\ManagerInterface;
use Magento\Framework\Exception\NoSuchEntityException;

/**
 * The CMS page or block a document belongs to: it must exist, and a publish cleans its cache the way a CMS save
 * does.
 */
class CmsEntities
{
    public function __construct(
        private readonly PageFactory $pageFactory,
        private readonly PageResource $pageResource,
        private readonly BlockFactory $blockFactory,
        private readonly BlockResource $blockResource,
        private readonly ManagerInterface $eventManager
    ) {
    }

    /**
     * @throws NoSuchEntityException
     */
    public function load(EntityType $type, int $id): Page|Block
    {
        if ($type === EntityType::Page) {
            $model = $this->pageFactory->create();
            $this->pageResource->load($model, $id);
        } else {
            $model = $this->blockFactory->create();
            $this->blockResource->load($model, $id);
        }
        if (!$model->getId()) {
            throw new NoSuchEntityException(__('No %1 with ID %2.', $type->urlName(), $id));
        }
        return $model;
    }

    /**
     * The tags a CMS save emits (`cms_p_<id>`, or `cms_b_<id>` and `cms_b_<identifier>`): Magento's own caches,
     * Varnish, and the cache bridge (spec 04, section 3.3; spec 08, section 4).
     */
    public function cleanCache(Page|Block $model): void
    {
        $model->cleanModelCache();
        $this->eventManager->dispatch('clean_cache_by_tags', ['object' => $model]);
    }
}
