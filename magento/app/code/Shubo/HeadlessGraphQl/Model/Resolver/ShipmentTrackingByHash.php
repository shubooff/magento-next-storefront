<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Model\Resolver;

use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Query\ResolverInterface;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
use Shubo\HeadlessGraphQl\Model\ShipmentTracks;

/**
 * `shipmentTrackingByHash(hash)` (spec 08 section 5): the shipments of a tracking link, each with its tracks (carrier,
 * title and number) and nothing else of the order, since the link is all it takes to ask.
 */
class ShipmentTrackingByHash implements ResolverInterface
{
    public function __construct(private readonly ShipmentTracks $tracks)
    {
    }

    /**
     * @param array<string, mixed>|null $value
     * @param array<string, mixed>|null $args
     * @return array{shipments: list<array{tracking: list<array{title: string, carrier: string, number: string|null}>}>}
     */
    public function resolve(Field $field, $context, ResolveInfo $info, ?array $value = null, ?array $args = null): array
    {
        $websiteId = (int) $context->getExtensionAttributes()->getStore()->getWebsiteId();
        $shipments = $this->tracks->find((string) ($args['hash'] ?? ''), $websiteId);
        return ['shipments' => array_map(static fn (array $tracking): array => ['tracking' => $tracking], $shipments)];
    }
}
