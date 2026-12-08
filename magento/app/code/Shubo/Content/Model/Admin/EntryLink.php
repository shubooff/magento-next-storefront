<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Admin;

use Magento\Cms\Model\ResourceModel\Block as BlockResource;
use Magento\Cms\Model\ResourceModel\Page as PageResource;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Store\Api\Data\StoreInterface;
use Magento\Store\Model\ScopeInterface;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;
use Magento\User\Model\User;
use Shubo\Content\Model\Auth\EditorSessions;
use Shubo\Content\Model\CmsEntities;
use Shubo\Content\Model\EntityType;

/**
 * The admin's way into the editor (spec 04, section 5, step 1): a one-time entry code for the admin, the entity and
 * a store view it is shown in, as a link to that store view's storefront.
 */
class EntryLink
{
    public const STOREFRONT_URL_PATH = 'web/secure/base_link_url';

    public function __construct(
        private readonly CmsEntities $entities,
        private readonly PageResource $pageResource,
        private readonly BlockResource $blockResource,
        private readonly StoreManagerInterface $storeManager,
        private readonly ScopeConfigInterface $config,
        private readonly EditorSessions $sessions,
        private readonly ResourceConnection $resource
    ) {
    }

    /**
     * The active store views the entity is shown in, in the store manager's order; "All Store Views" is each of
     * them.
     *
     * @return StoreInterface[] keyed by store ID
     */
    public function storeViews(EntityType $type, int $id): array
    {
        $resource = $type === EntityType::Page ? $this->pageResource : $this->blockResource;
        return $this->activeStoreViews(array_map('intval', $resource->lookupStoreIds($id)));
    }

    /**
     * `storeViews` for many entities in one query (the Pages and Blocks lists' row actions).
     *
     * @param int[] $ids
     * @return array<int, StoreInterface[]> entity ID => store views keyed by store ID
     */
    public function storeViewsOf(EntityType $type, array $ids): array
    {
        $ids = array_values(array_unique(array_map('intval', $ids)));
        if ($ids === []) {
            return [];
        }
        [$table, $column] = $type === EntityType::Page ? ['cms_page_store', 'page_id'] : ['cms_block_store', 'block_id'];
        $db = $this->resource->getConnection();
        $assigned = array_fill_keys($ids, []);
        $rows = $db->fetchAll(
            $db->select()->from($this->resource->getTableName($table), [$column, 'store_id'])->where("$column IN (?)", $ids)
        );
        foreach ($rows as $row) {
            $assigned[(int) $row[$column]][] = (int) $row['store_id'];
        }
        return array_map(fn (array $storeIds): array => $this->activeStoreViews($storeIds), $assigned);
    }

    /** The storefront's base URL of a store view (`web/secure/base_link_url`), or null when it is not an origin. */
    public function storefrontUrl(int $storeId): ?string
    {
        $base = (string) $this->config->getValue(self::STOREFRONT_URL_PATH, ScopeInterface::SCOPE_STORE, $storeId);
        return preg_match('#^https?://[^/?\#]+/$#', $base) === 1 ? $base : null;
    }

    /**
     * @param int[] $assigned store IDs an entity is assigned to (0 is "All Store Views")
     * @return StoreInterface[] keyed by store ID
     */
    private function activeStoreViews(array $assigned): array
    {
        $stores = [];
        foreach ($this->storeManager->getStores(false) as $store) {
            $storeId = (int) $store->getId();
            if ($storeId !== Store::DEFAULT_STORE_ID && (bool) $store->getIsActive()
                && (in_array(Store::DEFAULT_STORE_ID, $assigned, true) || in_array($storeId, $assigned, true))) {
                $stores[$storeId] = $store;
            }
        }
        return $stores;
    }

    /**
     * Makes the code and returns `<storefront>/editor/enter?code=…` for the store view, or for the entity's first
     * store view when none is given.
     *
     * @throws NoSuchEntityException when the entity does not exist
     * @throws LocalizedException when the store view does not show the entity or has no storefront URL
     */
    public function create(User $admin, EntityType $type, int $id, ?int $storeId = null): string
    {
        $this->entities->load($type, $id);
        $stores = $this->storeViews($type, $id);
        if ($stores === []) {
            throw new LocalizedException(__('This content is not assigned to a store view.'));
        }
        $storeId ??= (int) array_key_first($stores);
        if (!isset($stores[$storeId])) {
            throw new LocalizedException(__('This content is not shown in the chosen store view.'));
        }
        $base = $this->storefrontUrl($storeId);
        if ($base === null) {
            throw new LocalizedException(__(
                'The storefront URL of store view "%1" (%2) must be an origin with a trailing slash.',
                $stores[$storeId]->getName(),
                self::STOREFRONT_URL_PATH
            ));
        }
        $code = $this->sessions->createCode((int) $admin->getId(), $type, $id, $storeId);
        return $base . 'editor/enter?code=' . $code;
    }
}
