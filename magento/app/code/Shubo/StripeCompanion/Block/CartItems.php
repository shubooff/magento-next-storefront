<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Block;

use Magento\Catalog\Helper\Image;
use Magento\Catalog\Helper\Product\Configuration;
use Magento\Framework\Pricing\PriceCurrencyInterface;
use Magento\Framework\View\Element\Template;
use Magento\Framework\View\Element\Template\Context;
use Magento\Quote\Api\CartRepositoryInterface;
use Magento\Quote\Model\Quote;
use Magento\Quote\Model\Quote\Item;
use Magento\Tax\Model\Config as TaxConfig;

/**
 * A closed cart's lines and totals for the e-mails about a payment without an order, as Magento stored them: nothing is
 * collected again, so they are what the shopper paid for.
 *
 * @method int|null getQuoteId()
 */
class CartItems extends Template
{
    private ?Quote $quote = null;

    /** @param array<string, mixed> $data */
    public function __construct(
        Context $context,
        private readonly CartRepositoryInterface $carts,
        private readonly PriceCurrencyInterface $prices,
        private readonly Configuration $configuration,
        private readonly Image $images,
        private readonly TaxConfig $tax,
        array $data = []
    ) {
        parent::__construct($context, $data);
    }

    /**
     * @return list<array{name: string, details: string, parts: list<string>, picture: string, amount: string}>
     */
    public function getLines(): array
    {
        $quote = $this->quote();
        $inclTax = $this->tax->displayCartPricesInclTax($quote->getStoreId());
        $lines = [];
        foreach ($quote->getAllVisibleItems() as $item) {
            $children = $item->getChildren() ?: [];
            $lines[] = [
                'name' => (string) $item->getName(),
                'details' => implode(' · ', array_filter([
                    ...$this->options($item),
                    (string) __('Qty %1', (float) $item->getQty()),
                ])),
                'parts' => $item->getProductType() === 'bundle'
                    ? array_map(static fn (Item $child): string => (float) $child->getQty() . ' × ' . $child->getName(), array_values($children))
                    : [],
                'picture' => $this->picture([...($item->getProductType() === 'bundle' ? [] : $children), $item]),
                'amount' => $this->money((float) ($inclTax ? $item->getRowTotalInclTax() : $item->getRowTotal())),
            ];
        }
        return $lines;
    }

    /**
     * Magento's own totals, in its order; the stock names change to the boards'.
     *
     * @return list<array{label: string, amount: string, strong: bool}>
     */
    public function getTotals(): array
    {
        $names = [
            'shipping' => (string) __('Shipping'),
            'grand_total' => (string) __('Total'),
        ];
        $totals = [];
        // Magento stores shipping, discount and tax on the address the order is delivered to, not on the cart.
        $quote = $this->quote();
        $address = $quote->isVirtual() ? $quote->getBillingAddress() : $quote->getShippingAddress();
        foreach ($address->getTotals() as $code => $total) {
            if (!is_numeric($total->getValue())) {
                continue;
            }
            // As Magento's cart does: no tax of zero, unless the store asks for it.
            if ($code === 'tax' && (float) $total->getValue() === 0.0 && !$this->tax->displayCartZeroTax($quote->getStoreId())) {
                continue;
            }
            $totals[] = [
                'label' => $names[$code] ?? (string) $total->getTitle(),
                'amount' => $this->money((float) $total->getValue()),
                'strong' => $code === 'grand_total',
            ];
        }
        return $totals;
    }

    private function quote(): Quote
    {
        $quote = $this->quote ??= $this->carts->get((int) $this->getQuoteId());
        return $quote;
    }

    /** @return list<string> the variant's values, then the shopper's own options with their names */
    private function options(Item $item): array
    {
        $text = static fn (mixed $value): string => trim(strip_tags(is_array($value) ? implode(', ', $value) : (string) $value));
        $product = $item->getProduct();
        $type = $product->getTypeInstance();
        $variant = method_exists($type, 'getSelectedAttributesInfo') ? $type->getSelectedAttributesInfo($product) : [];
        $options = array_map(static fn (array $option): string => $text($option['value'] ?? ''), array_values($variant));
        foreach ($this->configuration->getCustomOptions($item) as $option) {
            $options[] = $text($option['label'] ?? '') . ': ' . $text($option['print_value'] ?? $option['value'] ?? '');
        }
        return $options;
    }

    /** @param list<Item> $items the variant first, then the product it belongs to */
    private function picture(array $items): string
    {
        foreach ($items as $item) {
            $product = $item->getProduct();
            if ($product->getSmallImage() && $product->getSmallImage() !== 'no_selection') {
                return $this->images
                    ->init($product, 'shubo_email_item', ['type' => 'small_image', 'width' => 112, 'height' => 140])
                    ->getUrl();
            }
        }
        return '';
    }

    private function money(float $amount): string
    {
        $quote = $this->quote();
        return $this->prices->format(
            $amount,
            false,
            PriceCurrencyInterface::DEFAULT_PRECISION,
            $quote->getStore(),
            $quote->getQuoteCurrencyCode()
        );
    }
}
