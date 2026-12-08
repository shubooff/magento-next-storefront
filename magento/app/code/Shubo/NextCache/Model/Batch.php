<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model;

/**
 * One request's content and the outbox rows it settles.
 */
final class Batch
{
    public const MODE_TAGS = 'tags';
    public const MODE_ALL = 'all';

    /**
     * @param string[] $tags
     * @param string[] $immediate subset of $tags
     * @param array<string, int> $collapsed bare tag => how many tags it replaced
     * @param string[] $purgeTags Magento tags to purge from Varnish again before sending
     * @param array<int, array{tag: string, queued_ms: int}> $rows outbox rows deleted when the request succeeds
     */
    public function __construct(
        public readonly string $mode,
        public readonly array $tags,
        public readonly array $immediate,
        public readonly array $collapsed,
        public readonly array $purgeTags,
        public readonly array $rows,
        public readonly int $oldestChangeMs
    ) {
    }

    /**
     * Identifies the content and the changes it settles, so only a retry of exactly the same rows reuses its
     * delivery ID. A tag saved again since (a newer queued_ms) needs a new ID: the storefront answers a
     * known ID as a replay without invalidating.
     */
    public function contentHash(): string
    {
        $tags = $this->tags;
        $immediate = $this->immediate;
        $collapsed = $this->collapsed;
        $rows = array_map(static fn (array $r): string => $r['tag'] . "\n" . $r['queued_ms'], $this->rows);
        sort($tags);
        sort($immediate);
        ksort($collapsed);
        sort($rows);
        return hash('sha256', json_encode([$this->mode, $tags, $immediate, $collapsed, $rows], JSON_THROW_ON_ERROR));
    }

    /** The request body of spec 01, section 5. */
    public function body(string $deliveryId, int $attempt, int $nowSeconds): string
    {
        return json_encode([
            'version' => 1,
            'id' => $deliveryId,
            'sent_at' => gmdate('Y-m-d\TH:i:s\Z', $nowSeconds),
            'mode' => $this->mode,
            'tags' => $this->tags,
            'immediate' => $this->immediate,
            'collapsed' => (object) $this->collapsed,
            'oldest_change_at' => gmdate('Y-m-d\TH:i:s\Z', intdiv($this->oldestChangeMs, 1000)),
            'attempt' => $attempt,
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }
}
