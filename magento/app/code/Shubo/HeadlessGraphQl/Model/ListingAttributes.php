<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Model;

use Magento\Catalog\Model\Product;
use Magento\Catalog\Model\ResourceModel\Eav\Attribute;
use Magento\Catalog\Model\ResourceModel\Product\CollectionFactory;
use Magento\Eav\Model\Config as EavConfig;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Store\Model\ScopeInterface;

/**
 * The attributes a product card shows (`listing_attributes`, D-091): the codes in the store's
 * `shubo_headless/listing/attributes`, read for a page of products with one collection load, never
 * a product load each (core's `custom_attributesV2` loads every product through the repository).
 */
class ListingAttributes
{
    public const CONFIG_PATH = 'shubo_headless/listing/attributes';

    /** At most this many codes are read, so a long list cannot widen every listing query. */
    public const MAX_CODES = 10;

    public function __construct(
        private readonly ScopeConfigInterface $scopeConfig,
        private readonly EavConfig $eavConfig,
        private readonly CollectionFactory $collectionFactory,
    ) {
    }

    /**
     * The configured codes, in their order: trimmed, lower case, unique, at most MAX_CODES.
     *
     * @return list<string>
     */
    public function codes(int $storeId): array
    {
        $raw = (string) $this->scopeConfig->getValue(self::CONFIG_PATH, ScopeInterface::SCOPE_STORE, $storeId);
        $codes = [];
        foreach (explode(',', $raw) as $code) {
            $code = strtolower(trim($code));
            if ($code !== '' && preg_match('/^[a-z][a-z0-9_]*$/', $code) === 1 && !in_array($code, $codes, true)) {
                $codes[] = $code;
            }
        }
        return array_slice($codes, 0, self::MAX_CODES);
    }

    /**
     * Each product's attributes, by product ID, in the configured order: a product without a value
     * for an attribute leaves it out.
     *
     * @param list<int> $productIds
     * @return array<int, list<array{code: string, label: string, value: string}>>
     */
    public function forProducts(int $storeId, array $productIds): array
    {
        $productIds = array_values(array_unique(array_filter($productIds, static fn (int $id): bool => $id > 0)));
        $result = array_fill_keys($productIds, []);
        $attributes = $this->attributes($storeId);
        if ($productIds === [] || $attributes === []) {
            return $result;
        }
        // Labels are read once per attribute here, never inside the product loop: core's
        // Table::getOptionText() and Attribute::getStoreLabel() query the database on every call.
        $options = [];
        $labels = [];
        foreach ($attributes as $code => $attribute) {
            $options[$code] = $attribute->usesSource() ? $this->optionLabels($attribute) : null;
            $labels[$code] = $this->label($attribute, $storeId);
        }
        $collection = $this->collectionFactory->create();
        $collection->setStoreId($storeId);
        $collection->addIdFilter($productIds);
        $collection->addAttributeToSelect(array_keys($attributes));
        /** @var Product $product */
        foreach ($collection as $product) {
            $id = (int) $product->getId();
            foreach (array_keys($attributes) as $code) {
                $value = $this->text($options[$code], $product->getData($code));
                if ($value !== null) {
                    $result[$id][] = ['code' => $code, 'label' => $labels[$code], 'value' => $value];
                }
            }
        }
        return $result;
    }

    /**
     * @return array<string, Attribute>
     */
    private function attributes(int $storeId): array
    {
        $attributes = [];
        foreach ($this->codes($storeId) as $code) {
            $attribute = $this->eavConfig->getAttribute(Product::ENTITY, $code);
            if ($attribute instanceof Attribute && $attribute->getId()) {
                $attribute->setStoreId($storeId);
                $attributes[$code] = $attribute;
            }
        }
        return $attributes;
    }

    /**
     * An option attribute's labels by option value, in Magento's option order, for the store the
     * attribute is set to: one read of the source's options (select, multi-select, yes/no).
     *
     * @return array<string, string>
     */
    private function optionLabels(Attribute $attribute): array
    {
        $labels = [];
        foreach ($attribute->getSource()->getAllOptions(false) as $option) {
            $value = $option['value'] ?? null;
            $label = $option['label'] ?? null;
            if (is_scalar($value) && (string) $value !== '' && is_scalar($label) && trim((string) $label) !== '') {
                $labels[(string) $value] = trim((string) $label);
            }
        }
        return $labels;
    }

    /**
     * An option attribute's labels (a multi-select's joined by ", ", in Magento's option order), else
     * the value; null when empty.
     *
     * @param array<string, string>|null $options the option labels, or null for an attribute without options
     */
    private function text(?array $options, mixed $raw): ?string
    {
        if ($raw === null || $raw === '' || is_array($raw) || is_object($raw)) {
            return null;
        }
        if ($options !== null) {
            $chosen = array_flip(array_map('trim', explode(',', (string) $raw)));
            $text = implode(', ', array_values(array_intersect_key($options, $chosen)));
            return $text === '' ? null : $text;
        }
        $text = trim((string) $raw);
        return $text === '' ? null : $text;
    }

    private function label(Attribute $attribute, int $storeId): string
    {
        $label = (string) $attribute->getStoreLabel($storeId);
        return $label !== '' ? $label : (string) $attribute->getAttributeCode();
    }
}
