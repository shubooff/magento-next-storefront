<?php
declare(strict_types=1);

namespace Shubo\ContentGraphQl\Model\Resolver;

use Magento\Catalog\Api\Data\ProductInterface;
use Magento\Catalog\Model\Product;
use Magento\CmsGraphQl\Model\Resolver\DataProvider\Block as BlockDataProvider;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Query\ResolverInterface;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
use Shubo\ContentGraphQl\Setup\Patch\Data\AddContentBlockAttribute;

/**
 * `ProductInterface.content_block`: the CMS block chosen in the product's `content_block` attribute (spec 04,
 * section 2), read like `cmsBlocks` reads a block, so it answers only a block that is active and assigned to this
 * store, and its `blocks_*` fields carry the published tree. `ContentBlockIdentity` adds the block's cache tags to
 * the response, so publishing the block purges the cached product response.
 */
class ContentBlock implements ResolverInterface
{
    public function __construct(private readonly BlockDataProvider $blocks)
    {
    }

    /**
     * @param array<string, mixed>|null $value
     * @param array<string, mixed>|null $args
     * @return array<string, mixed>|null
     * @throws LocalizedException
     */
    public function resolve(Field $field, $context, ResolveInfo $info, ?array $value = null, ?array $args = null): ?array
    {
        $product = $value['model'] ?? null;
        if (!$product instanceof ProductInterface) {
            throw new LocalizedException(__('"model" value should be specified'));
        }
        $storeId = (int) $context->getExtensionAttributes()->getStore()->getId();
        $blockId = $this->blockId($product, $storeId);
        if ($blockId === null) {
            return null;
        }
        try {
            return $this->blocks->getBlockById($blockId, $storeId);
        } catch (NoSuchEntityException) {
            return null; // deleted, inactive or not in this store
        }
    }

    private function blockId(ProductInterface $product, int $storeId): ?int
    {
        $code = AddContentBlockAttribute::ATTRIBUTE_CODE;
        if ($product instanceof Product && !$product->hasData($code) && $product->getId()) {
            // The products query selects the attributes named by the requested fields; any other loader may not.
            $raw = $product->getResource()->getAttributeRawValue((int) $product->getId(), $code, $storeId);
            $value = is_array($raw) ? ($raw[$code] ?? null) : $raw;
        } else {
            $value = $product instanceof Product ? $product->getData($code) : null;
        }
        if ($value === null || $value === false || $value === '' || !is_numeric($value) || (int) $value < 1) {
            return null;
        }
        return (int) $value;
    }
}
