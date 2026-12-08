<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Framework\FlagManager;

/**
 * The test-only GraphQL fault (#234): while it is on, `products(search: "e2e-graphql-fault")` throws, so a
 * cacheable GET query answers 200 with `errors[]` and, beside a field that resolved, partial data, as a
 * transient Magento fault does. No other query is touched, on or off. Off unless a test turned it on.
 */
class GraphQlFault
{
    public const SEARCH = 'e2e-graphql-fault';
    private const FLAG = 'shubo_e2efixtures_graphql_fault';

    public function __construct(private readonly FlagManager $flags)
    {
    }

    public function isOn(): bool
    {
        return (bool) $this->flags->getFlagData(self::FLAG);
    }

    public function set(bool $on): void
    {
        if ($on) {
            $this->flags->saveFlag(self::FLAG, true);
        } else {
            $this->flags->deleteFlag(self::FLAG);
        }
    }
}
