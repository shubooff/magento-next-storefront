<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Plugin;

use Magento\CatalogGraphQl\Model\Resolver\Aggregations;

/**
 * Gives each aggregation option its facet's attribute code (`attribute_code` on the option's array),
 * so `AggregationOption.swatch_data` can tell which attribute an option value belongs to (D-091).
 * Nothing the schema exposes changes.
 */
class AggregationOptionAttribute
{
    /**
     * @param mixed $result
     * @return mixed
     */
    public function afterResolve(Aggregations $subject, $result)
    {
        if (!is_array($result)) {
            return $result;
        }
        foreach ($result as $key => $aggregation) {
            if (!is_array($aggregation) || !isset($aggregation['attribute_code'], $aggregation['options'])
                || !is_array($aggregation['options'])) {
                continue;
            }
            foreach ($aggregation['options'] as $index => $option) {
                if (is_array($option)) {
                    $result[$key]['options'][$index]['attribute_code'] = (string) $aggregation['attribute_code'];
                }
            }
        }
        return $result;
    }
}
