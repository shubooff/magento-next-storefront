<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Model\Resolver;

use Magento\Catalog\Model\Product;
use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Query\Resolver\BatchRequestItemInterface;
use Magento\Framework\GraphQl\Query\Resolver\BatchResolverInterface;
use Magento\Framework\GraphQl\Query\Resolver\BatchResponse;
use Magento\Framework\GraphQl\Query\Resolver\ContextInterface;
use Shubo\HeadlessGraphQl\Model\ListingAttributes as ListingAttributesModel;

/**
 * `ProductInterface.listing_attributes` (D-091): resolved for every product of the answer at once.
 */
class ListingAttributes implements BatchResolverInterface
{
    public function __construct(private readonly ListingAttributesModel $listingAttributes)
    {
    }

    /**
     * @param BatchRequestItemInterface[] $requests
     */
    public function resolve(ContextInterface $context, Field $field, array $requests): BatchResponse
    {
        $storeId = (int) $context->getExtensionAttributes()->getStore()->getId();
        $ids = [];
        foreach ($requests as $request) {
            $id = $this->productId($request);
            if ($id !== null) {
                $ids[] = $id;
            }
        }
        $byProduct = $this->listingAttributes->forProducts($storeId, $ids);
        $response = new BatchResponse();
        foreach ($requests as $request) {
            $id = $this->productId($request);
            $response->addResponse($request, $id === null ? [] : ($byProduct[$id] ?? []));
        }
        return $response;
    }

    private function productId(BatchRequestItemInterface $request): ?int
    {
        $model = $request->getValue()['model'] ?? null;
        return $model instanceof Product && $model->getId() ? (int) $model->getId() : null;
    }
}
