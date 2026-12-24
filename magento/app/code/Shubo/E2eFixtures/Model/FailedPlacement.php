<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Framework\Exception\InputException;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\FlagManager;
use Magento\Quote\Model\MaskedQuoteIdToQuoteIdInterface;

/**
 * The test-only failed placement of one cart (P6-12, #74): Magento fails the next order placed from that cart after its
 * payment was taken (spec 06 section 8, case 2). `REFUSED` and `CRASHED` fail it before the order is saved, with an
 * error Magento shows and with one it hides; `SAVED` fails it after. `KILLED` ends PHP's
 * process after the payment, so nothing runs that would clean up. Kept in a flag, by quote ID, for TTL seconds at
 * most, and used once; the plugins `FailedOrder` and `FailedOrderAnswer` read it. Every other cart is untouched.
 */
class FailedPlacement
{
    public const FLAG = 'shubo_e2efixtures_failed_placement';

    public const TTL = 600;

    public const REFUSED = 'refused';
    public const CRASHED = 'crashed';
    public const SAVED = 'saved';
    public const KILLED = 'killed';

    private const KINDS = [self::REFUSED, self::CRASHED, self::SAVED, self::KILLED];

    public function __construct(
        private readonly FlagManager $flags,
        private readonly MaskedQuoteIdToQuoteIdInterface $maskedQuoteIds
    ) {
    }

    /**
     * Fails the next order of that cart (masked ID) as `$kind` says; an empty one removes it. Answers the kind set.
     *
     * @throws InputException for an unknown kind
     * @throws NoSuchEntityException for an unknown cart
     */
    public function set(string $maskedId, string $kind, ?int $now = null): string
    {
        if ($kind !== '' && !in_array($kind, self::KINDS, true)) {
            throw new InputException(__('Failed placement: the kind must be one of %1.', implode(', ', self::KINDS)));
        }
        $quoteId = $this->maskedQuoteIds->execute($maskedId);
        $now ??= time();
        $entries = $this->live($now);
        unset($entries[$quoteId]);
        if ($kind !== '') {
            $entries[$quoteId] = ['kind' => $kind, 'until' => $now + self::TTL];
        }
        $this->save($entries);
        return $kind;
    }

    /**
     * How the order of that quote fails, once, when it is one of `$kinds`: the entry is removed as it is read.
     *
     * @param string[] $kinds
     */
    public function take(int $quoteId, array $kinds, ?int $now = null): ?string
    {
        $entries = $this->live($now ?? time());
        $kind = $entries[$quoteId]['kind'] ?? null;
        if ($kind === null || !in_array($kind, $kinds, true)) {
            return null;
        }
        unset($entries[$quoteId]);
        $this->save($entries);
        return $kind;
    }

    /** @return array<int, array{kind: string, until: int}> */
    private function live(int $now): array
    {
        $data = $this->flags->getFlagData(self::FLAG);
        $entries = [];
        foreach (is_array($data) ? $data : [] as $quoteId => $entry) {
            if (is_array($entry) && is_string($entry['kind'] ?? null) && TimedSwitch::active($entry, $now)) {
                $entries[(int) $quoteId] = ['kind' => $entry['kind'], 'until' => $entry['until']];
            }
        }
        return $entries;
    }

    /** @param array<int, array{kind: string, until: int}> $entries */
    private function save(array $entries): void
    {
        if ($entries === []) {
            $this->flags->deleteFlag(self::FLAG);
            return;
        }
        $this->flags->saveFlag(self::FLAG, $entries);
    }
}
