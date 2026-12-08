<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Plugin;

use Magento\CatalogGraphQl\Model\Resolver\Products;
use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
use Shubo\E2eFixtures\Model\GraphQlFault;

/**
 * Throws in `products` for the fault's own search term while the fault is on (#234). A plain exception, not a
 * GraphQL one, so Magento answers "Internal server error" in `errors[]` with HTTP 200, as in the incident.
 */
class FaultyProductSearch
{
    public function __construct(private readonly GraphQlFault $fault)
    {
    }

    /**
     * @SuppressWarnings(PHPMD.UnusedFormalParameter)
     */
    public function beforeResolve(
        Products $subject,
        Field $field,
        $context,
        ResolveInfo $info,
        ?array $value = null,
        ?array $args = null
    ): void {
        // The term first: every other products query costs one comparison, never a database read.
        if (($args['search'] ?? null) === GraphQlFault::SEARCH && $this->fault->isOn()) {
            throw new \RuntimeException('Shubo_E2eFixtures: the test-only GraphQL fault is on.');
        }
    }
}
