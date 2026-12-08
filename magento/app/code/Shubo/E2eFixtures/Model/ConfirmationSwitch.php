<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Framework\FlagManager;

/**
 * The test-only switch that makes Magento ask new customers to confirm their address (#360), for the storefront's
 * browser test of registration with confirmation on (spec 05 section 3). While on, the plugin
 * `ForcedAccountConfirmation` answers `AccountConfirmation::isConfirmationRequired()` with true, whatever
 * `customer/create_account/confirm` says: no configuration is written, so there is no configuration cache to clean,
 * and a test that stops halfway leaves nothing behind once the switch lapses on its own after TTL seconds.
 *
 * One local Magento serves test runs in several worktrees, so changes are compare-and-set (`change()`), as with the
 * cache bridge's port: a run turns it on only when it is off, and off only when it is on; a second run that wants it
 * waits for the first.
 */
class ConfirmationSwitch
{
    public const TTL = 600;
    private const FLAG = 'shubo_e2efixtures_account_confirmation';

    public function __construct(private readonly FlagManager $flags)
    {
    }

    /** Whether the switch is on and has not lapsed. */
    public function isOn(?int $now = null): bool
    {
        $data = $this->flags->getFlagData(self::FLAG);
        return is_array($data) && self::active($data, $now ?? time());
    }

    /**
     * Turns the switch on (for TTL seconds) or off, only when its state is $expected; returns whether it did.
     */
    public function change(bool $on, bool $expected, ?int $now = null): bool
    {
        if ($this->isOn($now) !== $expected) {
            return false;
        }
        if ($on) {
            $this->flags->saveFlag(self::FLAG, ['until' => ($now ?? time()) + self::TTL]);
        } else {
            $this->flags->deleteFlag(self::FLAG);
        }
        return true;
    }

    /** @param array<string, mixed> $data */
    public static function active(array $data, int $now): bool
    {
        $until = $data['until'] ?? null;
        return is_int($until) && $until > $now;
    }
}
