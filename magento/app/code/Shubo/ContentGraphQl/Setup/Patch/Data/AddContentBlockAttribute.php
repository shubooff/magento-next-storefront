<?php
declare(strict_types=1);

namespace Shubo\ContentGraphQl\Setup\Patch\Data;

use Magento\Catalog\Model\Category\Attribute\Source\Page as CmsBlockSource;
use Magento\Catalog\Model\Product;
use Magento\Catalog\Model\ResourceModel\Eav\Attribute;
use Magento\Eav\Setup\EavSetup;
use Magento\Eav\Setup\EavSetupFactory;
use Magento\Framework\Setup\ModuleDataSetupInterface;
use Magento\Framework\Setup\Patch\DataPatchInterface;
use Magento\Framework\Setup\Patch\PatchRevertableInterface;

/**
 * The product attribute `content_block` (spec 04, section 2): the CMS block shown on the product page, chosen from
 * a list of blocks, per store view. It reaches GraphQL as `ProductInterface.content_block: CmsBlock`.
 *
 * It is a system attribute (`is_user_defined` 0) and is not visible on the front, filterable, comparable, sortable
 * or used in listings: with any of those, Magento's dynamic attribute reader would add it to `ProductInterface`
 * again as a scalar, which would clash with this module's `CmsBlock` field.
 */
class AddContentBlockAttribute implements DataPatchInterface, PatchRevertableInterface
{
    public const ATTRIBUTE_CODE = 'content_block';
    private const GROUP = 'Content';

    public function __construct(
        private readonly ModuleDataSetupInterface $moduleDataSetup,
        private readonly EavSetupFactory $eavSetupFactory
    ) {
    }

    public function apply(): self
    {
        $this->moduleDataSetup->getConnection()->startSetup();
        /** @var EavSetup $eavSetup */
        $eavSetup = $this->eavSetupFactory->create(['setup' => $this->moduleDataSetup]);
        $eavSetup->addAttribute(Product::ENTITY, self::ATTRIBUTE_CODE, [
            'type' => 'int',
            'label' => 'Content block',
            'input' => 'select',
            'source' => CmsBlockSource::class,
            'global' => Attribute::SCOPE_STORE,
            'group' => self::GROUP,
            'sort_order' => 100,
            'required' => false,
            'user_defined' => false,
            'default' => null,
            'visible' => true,
            'searchable' => false,
            'filterable' => false,
            'filterable_in_search' => false,
            'comparable' => false,
            'visible_on_front' => false,
            'used_in_product_listing' => false,
            'used_for_sort_by' => false,
            'is_used_in_grid' => false,
            'is_visible_in_grid' => false,
            'is_filterable_in_grid' => false,
            'unique' => false,
            'html_allowed_on_front' => false,
            'note' => 'Shown on the product page. Its content is edited visually on the block.',
        ]);
        $this->moduleDataSetup->getConnection()->endSetup();
        return $this;
    }

    public function revert(): void
    {
        $this->moduleDataSetup->getConnection()->startSetup();
        $this->eavSetupFactory->create(['setup' => $this->moduleDataSetup])
            ->removeAttribute(Product::ENTITY, self::ATTRIBUTE_CODE);
        $this->moduleDataSetup->getConnection()->endSetup();
    }

    public static function getDependencies(): array
    {
        return [];
    }

    public function getAliases(): array
    {
        return [];
    }
}
