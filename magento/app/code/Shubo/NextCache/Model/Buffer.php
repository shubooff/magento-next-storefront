<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model;

use Psr\Log\LoggerInterface;
use Shubo\NextCache\Api\TagQueueInterface;
use Shubo\NextCache\Model\ResourceModel\Outbox;

/**
 * The per-process tag buffer (spec 08, section 4.1). Web requests hold tags until shutdown, after their
 * transaction has committed or rolled back, and write once; CLI, cron and consumers write through on
 * every call. Never throws: a broken bridge must not block an admin save.
 */
class Buffer implements TagQueueInterface
{
    /** @var array<string, bool> tag => immediate */
    private array $tags = [];
    private bool $shutdownRegistered = false;

    public function __construct(
        private readonly Config $config,
        private readonly Outbox $outbox,
        private readonly LoggerInterface $logger,
        private readonly ?bool $writeThrough = null
    ) {
    }

    public function add(array $tags): void
    {
        try {
            if (!$this->config->isEnabled()) {
                return;
            }
            $accepted = [];
            foreach ($tags as $tag) {
                $tag = (string) $tag;
                if (TagRules::accepts($tag)) {
                    $accepted[$tag] = TagRules::isImmediate($tag);
                }
            }
            $this->buffer($accepted);
        } catch (\Throwable $e) {
            $this->logger->error('Collecting cache tags failed: ' . $e->getMessage(), ['exception' => $e]);
        }
    }

    public function addFlushAll(): void
    {
        $this->add([TagRules::FLUSH_ALL]);
    }

    /** Writes buffered tags now. Registered as a shutdown function for web requests. */
    public function flush(): void
    {
        if ($this->tags === []) {
            return;
        }
        $tags = $this->tags;
        $this->tags = [];
        try {
            $this->outbox->writePending($tags, (int) floor(microtime(true) * 1000));
        } catch (\Throwable $e) {
            $this->logger->error(
                sprintf('Writing %d cache tags to the outbox failed; they are lost: %s', count($tags), $e->getMessage()),
                ['exception' => $e]
            );
        }
    }

    /** @param array<string, bool> $tags */
    private function buffer(array $tags): void
    {
        if ($tags === []) {
            return;
        }
        foreach ($tags as $tag => $immediate) {
            $this->tags[$tag] = ($this->tags[$tag] ?? false) || $immediate;
        }
        if ($this->writeThrough ?? PHP_SAPI === 'cli') {
            $this->flush();
            return;
        }
        if (!$this->shutdownRegistered) {
            $this->shutdownRegistered = true;
            register_shutdown_function([$this, 'flush']);
        }
    }
}
