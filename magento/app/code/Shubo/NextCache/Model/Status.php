<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model;

use Shubo\NextCache\Model\ResourceModel\Outbox;

/**
 * What shubo:nextcache:status and the admin show.
 */
class Status
{
    public function __construct(
        private readonly Config $config,
        private readonly Outbox $outbox
    ) {
    }

    /**
     * @return array{enabled: bool, pending: int, targets: array<int, array<string, string>>}
     */
    public function read(): array
    {
        $configured = $this->config->targets();
        $targets = [];
        foreach (Config::TARGET_CODES as $code) {
            $target = $configured[$code] ?? null;
            $state = $this->outbox->state($code) ?? [];
            if ($target === null && $state === []) {
                continue;
            }
            $host = $target === null ? '' : (string) parse_url($target->url, PHP_URL_HOST);
            $targets[] = [
                'code' => $code,
                'url' => $target === null ? '(disabled or incomplete)' : $host . (string) parse_url($target->url, PHP_URL_PATH),
                'state' => match (true) {
                    (int) ($state['suspended'] ?? 0) === 1 => 'suspended',
                    (int) ($state['fail_count'] ?? 0) > 0 => 'failing',
                    default => 'ok',
                },
                'queued' => (string) $this->outbox->targetCount($code),
                'failures' => (string) (int) ($state['fail_count'] ?? 0),
                'next_attempt' => $this->time($state['next_attempt_at'] ?? null),
                'last_success' => $this->time($state['last_success_at'] ?? null),
                'last_error' => (string) ($state['last_error'] ?? ''),
            ];
        }
        return [
            'enabled' => $this->config->isEnabled(),
            'pending' => $this->outbox->pendingCount(),
            'targets' => $targets,
        ];
    }

    private function time(mixed $seconds): string
    {
        return empty($seconds) ? '-' : gmdate('Y-m-d H:i:s', (int) $seconds) . ' UTC';
    }
}
