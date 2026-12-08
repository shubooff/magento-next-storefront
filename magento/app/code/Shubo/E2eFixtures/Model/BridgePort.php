<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Framework\FlagManager;

/**
 * The test-only port of the cache bridge's primary target (#258): while set, the bridge delivers to the same scheme,
 * host and path as configured, on this port, so a browser test's own `next start` (on a free port) receives what an
 * admin save sends. Only the port changes, so the bridge cannot be pointed at another host. It lapses on its own after
 * TTL seconds, so a test that stops halfway leaves the bridge pointed at its configured storefront again.
 *
 * There is one bridge and so one override on a local Magento, while `test:e2e` may run in parallel worktrees on
 * their own ports (#159): changes are compare-and-set (`change()`), so a run claims the override only when none is in
 * force and releases only its own; a second run waits or fails instead of taking the first run's deliveries.
 */
class BridgePort
{
    public const TTL = 600;
    private const FLAG = 'shubo_e2efixtures_bridge_port';

    public function __construct(private readonly FlagManager $flags)
    {
    }

    /** The port in force, or null when none is set or it has lapsed. */
    public function current(?int $now = null): ?int
    {
        $data = $this->flags->getFlagData(self::FLAG);
        if (!is_array($data)) {
            return null;
        }
        return self::active($data, $now ?? time());
    }

    /**
     * Sets the port for TTL seconds (0 clears it), only when the port in force is $expected (0: none); returns
     * whether it did.
     */
    public function change(int $port, int $expected, ?int $now = null): bool
    {
        if (($this->current($now) ?? 0) !== $expected) {
            return false;
        }
        $this->set($port, $now);
        return true;
    }

    /** Sets the port for TTL seconds; 0 clears it. */
    public function set(int $port, ?int $now = null): void
    {
        if ($port === 0) {
            $this->flags->deleteFlag(self::FLAG);
            return;
        }
        $this->flags->saveFlag(self::FLAG, ['port' => $port, 'until' => ($now ?? time()) + self::TTL]);
    }

    /** @param array<string, mixed> $data */
    public static function active(array $data, int $now): ?int
    {
        $port = $data['port'] ?? null;
        $until = $data['until'] ?? null;
        if (!is_int($port) || !is_int($until) || $until <= $now || !self::valid($port)) {
            return null;
        }
        return $port;
    }

    public static function valid(int $port): bool
    {
        return $port >= 1 && $port <= 65535;
    }

    /** The URL with its port replaced; null when it has no scheme or host. */
    public static function withPort(string $url, int $port): ?string
    {
        $parts = parse_url($url);
        if (!is_array($parts) || !isset($parts['scheme'], $parts['host'])) {
            return null;
        }
        $host = str_contains($parts['host'], ':') && !str_starts_with($parts['host'], '[')
            ? '[' . $parts['host'] . ']'
            : $parts['host'];
        return $parts['scheme'] . '://' . $host . ':' . $port
            . ($parts['path'] ?? '')
            . (isset($parts['query']) ? '?' . $parts['query'] : '');
    }
}
