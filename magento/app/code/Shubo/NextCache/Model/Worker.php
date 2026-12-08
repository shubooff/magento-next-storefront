<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model;

use Magento\Framework\Lock\LockManagerInterface;
use Magento\Store\Model\StoreManagerInterface;
use Psr\Log\LoggerInterface;
use Shubo\NextCache\Model\ResourceModel\Outbox;

/**
 * The delivery loop (spec 08, section 4.3): fan out, enrich, collapse, purge Varnish again, sign, POST,
 * back off. One worker at a time, under a lock.
 */
class Worker
{
    public const LOCK = 'shubo_nextcache_worker';
    private const TICK_SECONDS = 2;
    private const BASE_DELAY = 10;
    private const MAX_DELAY = 1800;
    private const SUSPENDED_RETRY = 3600;

    public function __construct(
        private readonly Config $config,
        private readonly Outbox $outbox,
        private readonly BatchPlanner $planner,
        private readonly SenderInterface $sender,
        private readonly VarnishPurger $purger,
        private readonly StoreManagerInterface $storeManager,
        private readonly LockManagerInterface $lockManager,
        private readonly LoggerInterface $logger
    ) {
    }

    /**
     * Ticks every 2 seconds until $maxSeconds have passed. Returns false when another worker holds the lock.
     *
     * @param callable(string): void|null $report
     */
    public function run(int $maxSeconds, ?callable $report = null): bool
    {
        if (!$this->lockManager->lock(self::LOCK, 0)) {
            return false;
        }
        try {
            $deadline = microtime(true) + $maxSeconds;
            do {
                $started = microtime(true);
                $this->tick(null, $report);
                $sleep = self::TICK_SECONDS - (microtime(true) - $started);
                if (microtime(true) + max(0.0, $sleep) >= $deadline) {
                    break;
                }
                if ($sleep > 0) {
                    usleep((int) ($sleep * 1_000_000));
                }
            } while (true);
        } finally {
            $this->lockManager->unlock(self::LOCK);
        }
        return true;
    }

    /**
     * One pass without the batching window, under the same lock as run(). Returns false when another worker
     * holds it.
     *
     * @param callable(string): void|null $report
     */
    public function runOnce(?callable $report = null): bool
    {
        if (!$this->lockManager->lock(self::LOCK, 0)) {
            return false;
        }
        try {
            $this->tick(0, $report);
        } finally {
            $this->lockManager->unlock(self::LOCK);
        }
        return true;
    }

    /**
     * One pass over every target, without taking the lock (run() and runOnce() hold it). $windowMs overrides the batching window (0 sends what is pending now).
     *
     * @param callable(string): void|null $report
     */
    public function tick(?int $windowMs = null, ?callable $report = null): void
    {
        if (!$this->config->isEnabled()) {
            return;
        }
        $targets = $this->config->targets();
        if ($targets === []) {
            return;
        }
        $nowMs = (int) floor(microtime(true) * 1000);
        $active = [];
        foreach ($targets as $code => $target) {
            if (!$this->isSuspended($code)) {
                $active[] = $code;
            }
        }
        $this->outbox->fanOut($nowMs - ($windowMs ?? $this->config->windowMs()), $active);

        foreach ($targets as $code => $target) {
            try {
                $this->deliver($target, $report);
            } catch (\Throwable $e) {
                $this->logger->error(sprintf('Target %s: delivery failed: %s', $code, $e->getMessage()), ['exception' => $e]);
            }
        }
    }

    /** @param callable(string): void|null $report */
    private function deliver(Target $target, ?callable $report): void
    {
        $now = time();
        $state = $this->outbox->state($target->code) ?? [];
        if ((int) ($state['next_attempt_at'] ?? 0) > $now) {
            return;
        }
        $rows = $this->outbox->targetSet($target->code);
        if ($rows === []) {
            return;
        }
        $lastFlushAll = (int) ($state['last_flush_all_at'] ?? 0);
        $batch = $this->planner->plan(
            $rows,
            $this->outbox->skus($this->productIds($rows)),
            $this->storeCodes(),
            $this->config->collapseAfter(),
            $this->config->maxTags(),
            $lastFlushAll === 0 || $now - $lastFlushAll >= $this->config->flushAllMinInterval()
        );
        if ($batch === null) {
            return;
        }

        $hash = $batch->contentHash();
        $deliveryId = ($state['delivery_hash'] ?? null) === $hash && !empty($state['delivery_id'])
            ? (string) $state['delivery_id']
            : $this->uuid();
        $failCount = (int) ($state['fail_count'] ?? 0);
        $body = $batch->body($deliveryId, $failCount + 1, $now);

        if (!$this->purger->purge($batch->purgeTags)) {
            $this->logger->warning(sprintf('Target %s: purging Varnish again failed; sending anyway.', $target->code));
        }

        $headers = [
            'Content-Type' => 'application/json',
            'User-Agent' => 'Shubo-NextCache/1',
            'X-Shubo-Delivery' => $deliveryId,
            'X-Shubo-Timestamp' => (string) $now,
            'X-Shubo-Signature' => Signer::sign($target->secret, $now, $body),
        ];
        if ($target->header !== null && str_contains($target->header, ':')) {
            [$name, $value] = array_map('trim', explode(':', $target->header, 2));
            if ($name !== '' && preg_match('/^[A-Za-z0-9-]+$/', $name) === 1) {
                $headers[$name] = $value;
            }
        }

        $result = $this->sender->post($target->url, $body, $headers, $this->config->timeoutSeconds());
        $summary = sprintf(
            '%s: %s %d tag(s) [%s%s]%s -> %s',
            $target->code,
            $batch->mode,
            count($batch->tags),
            implode(' ', array_slice($batch->tags, 0, 10)),
            count($batch->tags) > 10 ? ' ...' : '',
            $batch->collapsed === [] ? '' : ' (collapsed ' . json_encode($batch->collapsed) . ')',
            $result->isSuccess() ? 'HTTP ' . $result->status : ($result->error ?? 'failed')
        );
        if ($report !== null) {
            $report($summary);
        }

        if ($result->isSuccess()) {
            $this->outbox->deleteSent($target->code, $batch->rows);
            $this->outbox->saveState($target->code, [
                'fail_count' => 0,
                'failing_since' => null,
                'next_attempt_at' => 0,
                'last_success_at' => $now,
                'last_flush_all_at' => $batch->mode === Batch::MODE_ALL ? $now : ($state['last_flush_all_at'] ?? null),
                'last_error' => null,
                'suspended' => 0,
                'delivery_id' => null,
                'delivery_hash' => null,
            ]);
            $this->logger->info($summary);
            return;
        }

        $failCount++;
        $failingSince = (int) ($state['failing_since'] ?? 0) ?: $now;
        $suspended = (int) ($state['suspended'] ?? 0) === 1;
        if (!$suspended && $now - $failingSince >= $this->config->giveUpAfterSeconds()) {
            $this->outbox->replaceWithFlushAll($target->code, $now * 1000);
            $suspended = true;
            $this->logger->error(sprintf(
                'Target %s has failed since %s; its tags are replaced by one full flush and it is retried hourly.',
                $target->code,
                gmdate('c', $failingSince)
            ));
        }
        $delay = $suspended
            ? self::SUSPENDED_RETRY
            : (int) round(min(self::BASE_DELAY * 3 ** ($failCount - 1), self::MAX_DELAY) * (0.8 + mt_rand(0, 400) / 1000));
        $this->outbox->saveState($target->code, [
            'fail_count' => $failCount,
            'failing_since' => $failingSince,
            'next_attempt_at' => $now + $delay,
            'last_error' => substr($result->error ?? ('HTTP ' . $result->status), 0, 255),
            'suspended' => $suspended ? 1 : 0,
            'delivery_id' => $deliveryId,
            'delivery_hash' => $hash,
        ]);
        $level = in_array($result->status, [401, 403], true) ? 'error' : 'warning';
        $this->logger->log($level, $summary . sprintf('; retry in %d s', $delay));
    }

    /** Clears every configured target's back-off and suspension, so the next pass sends at once. */
    public function retryNow(): void
    {
        foreach (array_keys($this->config->targets()) as $code) {
            if ($this->outbox->state($code) !== null) {
                $this->outbox->saveState($code, ['next_attempt_at' => 0, 'suspended' => 0]);
            }
        }
    }

    private function isSuspended(string $code): bool
    {
        return (int) ($this->outbox->state($code)['suspended'] ?? 0) === 1;
    }

    /**
     * @param array<int, array{tag: string}> $rows
     * @return int[]
     */
    private function productIds(array $rows): array
    {
        $ids = [];
        foreach ($rows as $row) {
            $id = TagRules::productId($row['tag']);
            if ($id !== null) {
                $ids[] = $id;
            }
        }
        return $ids;
    }

    /** @return array<int, string> */
    private function storeCodes(): array
    {
        $codes = [];
        foreach ($this->storeManager->getStores(false) as $store) {
            $codes[(int) $store->getId()] = (string) $store->getCode();
        }
        return $codes;
    }

    private function uuid(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }
}
