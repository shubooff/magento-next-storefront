<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Cms\Model\BlockFactory;
use Magento\Cms\Model\ResourceModel\Block as BlockResource;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\Exception\LocalizedException;
use Magento\Store\Api\Data\StoreInterface;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;

/**
 * The shop's five global slots (spec 04, sections 3.6 and 4.6; D-114), found by their blocks' identifiers: for each
 * active store view, every block of the identifier assigned to it or to All Store Views, active or disabled, and the
 * one the shop serves (`ServedBlock`: the store view's own active block, else the All Store Views one). Also the slot
 * blocks' protection: an identifier that cannot change, and a last block that cannot be deleted or moved to other store
 * views.
 */
class ShopAreas
{
    /** identifier => purpose, in the page's order */
    public const SLOTS = [
        'storefront-announcement' => 'Announcement bar',
        'storefront-footer' => 'Footer columns',
        'storefront-nav-extra' => 'Menu extras',
        'storefront-delivery-note' => 'Delivery note',
        'storefront-contact' => 'Contact details',
    ];

    public function __construct(
        private readonly ResourceConnection $resource,
        private readonly StoreManagerInterface $storeManager,
        private readonly ServedBlock $servedBlock,
        private readonly BlockFactory $blockFactory,
        private readonly BlockResource $blockResource
    ) {
    }

    public static function isSlot(string $identifier): bool
    {
        return isset(self::SLOTS[$identifier]);
    }

    /** @return StoreInterface[] the active store views, keyed by ID */
    public function storeViews(): array
    {
        $stores = [];
        foreach ($this->storeManager->getStores(false) as $store) {
            if ((int) $store->getId() !== Store::DEFAULT_STORE_ID && (bool) $store->getIsActive()) {
                $stores[(int) $store->getId()] = $store;
            }
        }
        return $stores;
    }

    /**
     * Every slot of every active store view: the blocks of its identifier assigned to the store view or to All Store
     * Views (active or not) and the one the shop serves, read in one query for all.
     *
     * @return array<int, array<string, array{blocks: list<array{id: int, title: string, is_active: bool, stores: int[], status: string}>, served: ?int}>>
     *     store ID => identifier => the slot
     */
    public function all(): array
    {
        $blocks = $this->slotBlocks();
        $areas = [];
        foreach ($this->storeViews() as $storeId => $store) {
            foreach (array_keys(self::SLOTS) as $identifier) {
                $here = array_values(array_filter(
                    $blocks[$identifier] ?? [],
                    static fn (array $block): bool => self::covers($block['stores'], $storeId)
                ));
                $areas[$storeId][$identifier] = ['blocks' => $here, 'served' => $this->served($identifier, $storeId)];
            }
        }
        return $areas;
    }

    /** The ID of the block the shop serves for the identifier in the store view, or null (`ServedBlock`). */
    public function served(string $identifier, int $storeId): ?int
    {
        return $this->servedBlock->id($identifier, $storeId);
    }

    /**
     * Creates the missing block of a slot in a store view: an enabled block with the slot's identifier and purpose as
     * its title, for All Store Views when no store view has one, else for this store view; no document. Refused when
     * a block of the identifier is assigned to the store view or to All Store Views, active or not.
     *
     * @throws LocalizedException
     */
    public function create(string $identifier, int $storeId): int
    {
        if (!self::isSlot($identifier) || !isset($this->storeViews()[$storeId])) {
            throw new LocalizedException(__('There is no such shop area.'));
        }
        $blocks = $this->slotBlocks()[$identifier] ?? [];
        foreach ($blocks as $block) {
            if (self::covers($block['stores'], $storeId)) {
                throw new LocalizedException(__('This store view already has a block for this area.'));
            }
        }
        $model = $this->blockFactory->create();
        $model->setData([
            'identifier' => $identifier,
            'title' => 'Storefront: ' . strtolower(self::SLOTS[$identifier]),
            'is_active' => 1,
            'content' => '',
            'store_id' => [$blocks === [] ? Store::DEFAULT_STORE_ID : $storeId],
        ]);
        $this->blockResource->save($model);
        return (int) $model->getId();
    }

    /**
     * Why a slot block may not lose its identifier, be deleted or change its store views, or null when it may (spec 04,
     * section 3.6): its identifier cannot change; it cannot be deleted, or assigned to other store views, while that
     * would leave some active store view without any block of its identifier (directly or through All Store Views).
     *
     * @param int[]|null $newStores the store views it is saved with; null when they do not change
     */
    public function refusal(int $blockId, ?string $newIdentifier = null, bool $delete = false, ?array $newStores = null): ?string
    {
        $row = $this->row($blockId);
        if ($row === null || !self::isSlot($row['identifier'])) {
            return null;
        }
        $purpose = self::SLOTS[$row['identifier']];
        if ($newIdentifier !== null && $newIdentifier !== $row['identifier']) {
            return (string) __(
                'The block "%1" is the shop\'s %2: its identifier "%3" cannot change, or the area would be empty. Make a new block for other content.',
                $row['title'],
                strtolower($purpose),
                $row['identifier']
            );
        }
        if ($delete) {
            return $this->deletionRefusal([$blockId]);
        }
        if ($newStores === null) {
            return null;
        }
        $newStores = array_values(array_unique(array_map('intval', $newStores)));
        sort($newStores);
        $oldStores = $row['stores'];
        sort($oldStores);
        return $newStores === $oldStores ? null : $this->orphaned(
            [$blockId => $newStores],
            'The block "%1" is the last %2 (%3) of store view(s) %4: assigning it to other store views would leave the area there without a block. Make a block for those store views first, or keep this one for them.'
        );
    }

    /**
     * Why deleting these blocks together is refused, or null: it would leave a slot of some active store view
     * without any block of its identifier (one assigned to the store view or to All Store Views, active or not).
     *
     * @param int[] $blockIds
     */
    public function deletionRefusal(array $blockIds): ?string
    {
        return $this->orphaned(
            array_fill_keys(array_map('intval', $blockIds), []),
            'The block "%1" is the last %2 (%3) of store view(s) %4: deleting it would leave the area without a block. Disable it to hide the area, or publish an empty tree on it.'
        );
    }

    /**
     * The refusal, in `$message` (block title, purpose, identifier, store views), for each changed block that leaves a
     * slot of some active store view it covers now without any block of its identifier once the changes are made.
     *
     * @param array<int, int[]> $changes block ID => its store views after the change ([] when deleted)
     */
    private function orphaned(array $changes, string $message): ?string
    {
        $reasons = [];
        foreach ($this->slotBlocks() as $identifier => $blocks) {
            $after = array_map(
                static fn (array $block): array => isset($changes[$block['id']]) ? ['stores' => $changes[$block['id']]] + $block : $block,
                $blocks
            );
            foreach ($blocks as $block) {
                if (!isset($changes[$block['id']])) {
                    continue;
                }
                $orphaned = [];
                foreach ($this->storeViews() as $storeId => $store) {
                    $covered = array_filter($after, static fn (array $other): bool => self::covers($other['stores'], $storeId));
                    if (self::covers($block['stores'], $storeId) && $covered === []) {
                        $orphaned[] = $store->getName();
                    }
                }
                if ($orphaned !== []) {
                    $reasons[] = (string) __(
                        $message,
                        $block['title'],
                        strtolower(self::SLOTS[$identifier]),
                        $identifier,
                        implode(', ', $orphaned)
                    );
                }
            }
        }
        return $reasons === [] ? null : implode(' ', $reasons);
    }

    /** @param int[] $stores */
    private static function covers(array $stores, int $storeId): bool
    {
        return in_array(Store::DEFAULT_STORE_ID, $stores, true) || in_array($storeId, $stores, true);
    }

    /**
     * The slot blocks, with their store views and content status.
     *
     * @return array<string, list<array{id: int, title: string, is_active: bool, stores: int[], status: string}>>
     */
    private function slotBlocks(): array
    {
        $db = $this->resource->getConnection();
        $rows = $db->fetchAll(
            $db->select()
                ->from(['b' => $this->resource->getTableName('cms_block')], ['block_id', 'identifier', 'title', 'is_active', 'content'])
                ->joinLeft(['bs' => $this->resource->getTableName('cms_block_store')], 'bs.block_id = b.block_id', ['store_id'])
                ->joinLeft(
                    ['d' => $this->resource->getTableName(DocumentService::DOCUMENTS)],
                    "d.entity_type = 'cms_block' AND d.entity_id = b.block_id",
                    ['published_json' => new \Zend_Db_Expr('d.published_json IS NOT NULL'), 'draft_json' => new \Zend_Db_Expr('d.draft_json IS NOT NULL'), 'document_id']
                )
                ->where('b.identifier IN (?)', array_keys(self::SLOTS))
                ->order(['b.block_id'])
        );
        $blocks = [];
        foreach ($rows as $row) {
            $id = (int) $row['block_id'];
            if (!isset($blocks[$row['identifier']][$id])) {
                $document = $row['document_id'] === null ? null : [
                    'published_json' => $row['published_json'] ? '1' : null,
                    'draft_json' => $row['draft_json'] ? '1' : null,
                ];
                $blocks[$row['identifier']][$id] = [
                    'id' => $id,
                    'title' => (string) $row['title'],
                    'is_active' => (bool) $row['is_active'],
                    'stores' => [],
                    'status' => ContentStatus::of($document, $row['content']),
                ];
            }
            if ($row['store_id'] !== null) {
                $blocks[$row['identifier']][$id]['stores'][] = (int) $row['store_id'];
            }
        }
        return array_map('array_values', $blocks);
    }

    /** @return array{identifier: string, title: string, stores: int[]}|null */
    private function row(int $blockId): ?array
    {
        $db = $this->resource->getConnection();
        $row = $db->fetchRow(
            $db->select()->from($this->resource->getTableName('cms_block'), ['identifier', 'title'])->where('block_id = ?', $blockId)
        );
        if (!$row) {
            return null;
        }
        $stores = $db->fetchCol(
            $db->select()->from($this->resource->getTableName('cms_block_store'), ['store_id'])->where('block_id = ?', $blockId)
        );
        return ['identifier' => (string) $row['identifier'], 'title' => (string) $row['title'], 'stores' => array_map('intval', $stores)];
    }
}
