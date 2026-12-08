<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Cms\Model\Block;
use Magento\Cms\Model\BlockFactory;
use Magento\Cms\Model\Page;
use Magento\Cms\Model\PageFactory;
use Magento\Cms\Model\ResourceModel\Block as BlockResource;
use Magento\Cms\Model\ResourceModel\Block\CollectionFactory as BlockCollectionFactory;
use Magento\Cms\Model\ResourceModel\Page as PageResource;
use Magento\Cms\Model\ResourceModel\Page\CollectionFactory as PageCollectionFactory;
use Magento\Store\Model\Store;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Model\TreeInstaller;

/**
 * The fixtures' CMS pages and blocks and their published block trees (Definition::CMS_PAGES, CmsBlocksPage through
 * installPage(), and CmsContentFixtures through installBlock(), which the Installer calls once what they refer to
 * exists). A page or block is saved only when it is missing or differs, and its tree is published only when the published tree differs or a draft exists, so a second
 * run changes nothing. A publish is written by Shubo_Content's TreeInstaller, as DocumentService writes one, by no
 * admin.
 */
class CmsInstaller
{
    private const AUTHOR = 'Shubo_E2eFixtures';

    public function __construct(
        private readonly PageFactory $pageFactory,
        private readonly PageResource $pageResource,
        private readonly PageCollectionFactory $pageCollectionFactory,
        private readonly TreeInstaller $trees,
        private readonly BlockFactory $blockFactory,
        private readonly BlockResource $blockResource,
        private readonly BlockCollectionFactory $blockCollectionFactory
    ) {
    }

    /**
     * @return array<string, array<string, int>> kind (page, tree) => outcome => count
     */
    public function install(): array
    {
        $counts = [];
        foreach (Definition::CMS_PAGES as $identifier => $definition) {
            $counts = $this->installPage($identifier, $definition['title'], $definition['tree'], $counts);
        }
        return $counts;
    }

    /**
     * One page and its published tree, for a page whose tree is built at install (CmsBlocksPage), added to `$counts`.
     *
     * @param array<string, mixed> $tree
     * @param array<string, array<string, int>> $counts
     * @return array<string, array<string, int>>
     */
    public function installPage(string $identifier, string $title, array $tree, array $counts = []): array
    {
        [$page, $outcome] = $this->page($identifier, $title);
        $counts['cms page'][$outcome] = ($counts['cms page'][$outcome] ?? 0) + 1;
        $outcome = $this->publish($page, 'cms_page', Definition::cmsJson($tree));
        $counts['cms tree'][$outcome] = ($counts['cms tree'][$outcome] ?? 0) + 1;
        return $counts;
    }

    /**
     * One active CMS block of the default store view and its published tree, added to `$counts`; returns the block's
     * ID through `$id`.
     *
     * @param array<string, mixed> $tree
     * @param array<string, array<string, int>> $counts
     * @return array<string, array<string, int>>
     */
    public function installBlock(
        string $identifier,
        string $title,
        array $tree,
        array $counts = [],
        ?int &$id = null,
        bool $active = true
    ): array {
        [$block, $outcome] = $this->block($identifier, $title, $active);
        $counts['cms block'][$outcome] = ($counts['cms block'][$outcome] ?? 0) + 1;
        $outcome = $this->publish($block, 'cms_block', Definition::cmsJson($tree));
        $counts['cms block tree'][$outcome] = ($counts['cms block tree'][$outcome] ?? 0) + 1;
        $id = (int) $block->getId();
        return $counts;
    }

    /** The fixture block of the default store view; a block of that identifier in another store view is not ours. */
    public function findBlock(string $identifier): ?Block
    {
        $id = $this->blockCollectionFactory->create()
            ->addFieldToFilter('identifier', $identifier)
            ->addStoreFilter(Store::DEFAULT_STORE_ID, false)
            ->getFirstItem()
            ->getId();
        if ($id === null) {
            return null;
        }
        $block = $this->blockFactory->create();
        $this->blockResource->load($block, (int) $id);
        return $block;
    }

    /** @return array{0: Block, 1: string} the block and created, updated or unchanged */
    private function block(string $identifier, string $title, bool $active = true): array
    {
        $block = $this->findBlock($identifier);
        $wanted = ['title' => $title, 'is_active' => $active ? '1' : '0', 'content' => ''];
        if ($block !== null) {
            $same = array_map('strval', array_values((array) $block->getStores())) === [(string) Store::DEFAULT_STORE_ID];
            foreach ($wanted as $field => $value) {
                $same = $same && (string) $block->getData($field) === $value;
            }
            if ($same) {
                return [$block, 'unchanged'];
            }
        }
        $outcome = $block === null ? 'created' : 'updated';
        $block ??= $this->blockFactory->create();
        $block->setIdentifier($identifier);
        $block->addData($wanted);
        $block->setStores([Store::DEFAULT_STORE_ID]);
        $this->blockResource->save($block);
        return [$block, $outcome];
    }

    /**
     * Deletes the fixtures' pages; Shubo_Content's observer deletes their documents and revisions.
     *
     * @return array<string, array<string, int>>
     */
    public function remove(): array
    {
        $counts = [];
        foreach ([...array_keys(Definition::CMS_PAGES), CmsBlocksPage::IDENTIFIER] as $identifier) {
            $page = $this->find($identifier);
            if ($page !== null) {
                $this->pageResource->delete($page);
                $counts['cms page']['deleted'] = ($counts['cms page']['deleted'] ?? 0) + 1;
            }
        }
        foreach (CmsContentFixtures::BLOCKS as $identifier) {
            $block = $this->findBlock($identifier);
            if ($block !== null) {
                $this->blockResource->delete($block);
                $counts['cms block']['deleted'] = ($counts['cms block']['deleted'] ?? 0) + 1;
            }
        }
        return $counts;
    }

    /** The fixture page of the default store view; a page of that identifier in another store view is not ours. */
    public function find(string $identifier): ?Page
    {
        $id = $this->pageCollectionFactory->create()
            ->addFieldToFilter('identifier', $identifier)
            ->addStoreFilter(Store::DEFAULT_STORE_ID, false)
            ->getFirstItem()
            ->getId();
        if ($id === null) {
            return null;
        }
        $page = $this->pageFactory->create();
        $this->pageResource->load($page, (int) $id);
        return $page;
    }

    /** @return array{0: Page, 1: string} the page and created, updated or unchanged */
    private function page(string $identifier, string $title): array
    {
        $page = $this->find($identifier);
        $wanted = ['title' => $title, 'is_active' => '1', 'page_layout' => '1column', 'content_heading' => '',
            'content' => '', 'meta_description' => ''];
        if ($page !== null) {
            $same = array_map('strval', array_values((array) $page->getStores())) === [(string) Store::DEFAULT_STORE_ID];
            foreach ($wanted as $field => $value) {
                $same = $same && (string) $page->getData($field) === $value;
            }
            if ($same) {
                return [$page, 'unchanged'];
            }
        }
        $outcome = $page === null ? 'created' : 'updated';
        $page ??= $this->pageFactory->create();
        $page->setIdentifier($identifier);
        $page->addData($wanted);
        $page->setStores([Store::DEFAULT_STORE_ID]);
        $this->pageResource->save($page);
        return [$page, $outcome];
    }

    /** @return string published or unchanged */
    private function publish(Page|Block $entity, string $type, string $json): string
    {
        return $this->trees->publish(
            $type === 'cms_block' ? EntityType::Block : EntityType::Page,
            $entity,
            $json,
            Definition::CMS_SCHEMA_VERSION,
            self::AUTHOR
        );
    }
}
