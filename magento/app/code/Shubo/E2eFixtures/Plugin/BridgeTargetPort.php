<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Plugin;

use Shubo\E2eFixtures\Model\BridgePort;
use Shubo\NextCache\Model\Config;
use Shubo\NextCache\Model\Target;

/**
 * While a test has set a port (#258, BridgePort), the cache bridge's primary target is the configured URL on that
 * port. Nothing else of the target changes: the secret and the extra header stay the configured ones.
 */
class BridgeTargetPort
{
    public function __construct(private readonly BridgePort $port)
    {
    }

    /**
     * @param Target[] $targets
     * @return Target[]
     * @SuppressWarnings(PHPMD.UnusedFormalParameter)
     */
    public function afterTargets(Config $subject, array $targets): array
    {
        $primary = $targets['primary'] ?? null;
        if ($primary === null) {
            return $targets;
        }
        $port = $this->port->current();
        $url = $port === null ? null : BridgePort::withPort($primary->url, $port);
        if ($url !== null) {
            $targets['primary'] = new Target($primary->code, $url, $primary->secret, $primary->header);
        }
        return $targets;
    }
}
