<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Model\Resolver;

use Magento\Catalog\Model\Product;
use Magento\Catalog\Model\ResourceModel\Eav\Attribute;
use Magento\Eav\Model\Config as EavConfig;
use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Query\Resolver\BatchRequestItemInterface;
use Magento\Framework\GraphQl\Query\Resolver\BatchResolverInterface;
use Magento\Framework\GraphQl\Query\Resolver\BatchResponse;
use Magento\Framework\GraphQl\Query\Resolver\ContextInterface;
use Magento\Swatches\Helper\Data as SwatchHelper;
use Magento\Swatches\Helper\Media as SwatchMedia;
use Magento\Swatches\Model\Swatch;

/**
 * `AggregationOption.swatch_data` (D-091): the swatch of a facet option whose attribute is a swatch
 * attribute, in core's `SwatchDataInterface` shapes (colour, image with its thumbnail, text), read for
 * every option of the answer with one swatch query. Null for any other option (price, category, a
 * plain select, an option without a swatch).
 */
class AggregationOptionSwatch implements BatchResolverInterface
{
    public function __construct(
        private readonly EavConfig $eavConfig,
        private readonly SwatchHelper $swatchHelper,
        private readonly SwatchMedia $swatchMedia,
    ) {
    }

    /**
     * @param BatchRequestItemInterface[] $requests
     */
    public function resolve(ContextInterface $context, Field $field, array $requests): BatchResponse
    {
        $swatchAttributes = [];
        $optionIds = [];
        foreach ($requests as $request) {
            [$code, $optionId] = $this->option($request);
            if ($code === null || $optionId === null) {
                continue;
            }
            $swatchAttributes[$code] ??= $this->isSwatchAttribute($code);
            if ($swatchAttributes[$code]) {
                $optionIds[$optionId] = $optionId;
            }
        }
        $swatches = $optionIds === [] ? [] : $this->swatchHelper->getSwatchesByOptionsId(array_values($optionIds));
        $response = new BatchResponse();
        foreach ($requests as $request) {
            [$code, $optionId] = $this->option($request);
            $data = null;
            if ($code !== null && $optionId !== null && ($swatchAttributes[$code] ?? false)) {
                $data = $this->swatchData($swatches[$optionId] ?? null);
            }
            $response->addResponse($request, $data);
        }
        return $response;
    }

    /**
     * @return array{0: ?string, 1: ?string}
     */
    private function option(BatchRequestItemInterface $request): array
    {
        $value = $request->getValue();
        $code = isset($value['attribute_code']) ? (string) $value['attribute_code'] : null;
        $optionId = isset($value['value']) ? (string) $value['value'] : null;
        // Option IDs are whole numbers; price ranges and category uids never are swatches.
        if ($optionId === null || preg_match('/^[1-9][0-9]*$/', $optionId) !== 1) {
            $optionId = null;
        }
        return [$code, $optionId];
    }

    private function isSwatchAttribute(string $code): bool
    {
        $attribute = $this->eavConfig->getAttribute(Product::ENTITY, $code);
        return $attribute instanceof Attribute && $attribute->getId() && $this->swatchHelper->isSwatchAttribute($attribute);
    }

    /**
     * @param array<string, mixed>|null $swatch
     * @return array{type: int, value: string, thumbnail?: string}|null
     */
    private function swatchData(?array $swatch): ?array
    {
        if (!isset($swatch['type'], $swatch['value']) || (string) $swatch['value'] === '') {
            return null;
        }
        $type = (int) $swatch['type'];
        $value = (string) $swatch['value'];
        $data = ['type' => $type, 'value' => $value];
        if ($type === Swatch::SWATCH_TYPE_VISUAL_IMAGE) {
            $data['thumbnail'] = $this->swatchMedia->getSwatchAttributeImage(Swatch::SWATCH_THUMBNAIL_NAME, $value);
        } elseif ($type !== Swatch::SWATCH_TYPE_VISUAL_COLOR && $type !== Swatch::SWATCH_TYPE_TEXTUAL) {
            return null;
        }
        return $data;
    }
}
