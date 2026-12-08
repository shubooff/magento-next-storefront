<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\Encryption\EncryptorInterface;

class Config
{
    public const TARGET_CODES = ['primary', 'secondary'];

    public const STOREFRONT_MAX_TAGS = 128;

    private const PREFIX = 'shubo_nextcache/';

    public function __construct(
        private readonly ScopeConfigInterface $scopeConfig,
        private readonly EncryptorInterface $encryptor
    ) {
    }

    public function isEnabled(): bool
    {
        return $this->scopeConfig->isSetFlag(self::PREFIX . 'general/enabled');
    }

    /**
     * Enabled targets with a URL and a secret; a target missing either is skipped.
     *
     * @return Target[]
     */
    public function targets(): array
    {
        $targets = [];
        foreach (self::TARGET_CODES as $code) {
            $path = self::PREFIX . 'target_' . $code . '/';
            if (!$this->scopeConfig->isSetFlag($path . 'enabled')) {
                continue;
            }
            $url = trim((string) $this->scopeConfig->getValue($path . 'url'));
            $secret = $this->secret($path . 'secret');
            if ($url === '' || $secret === '') {
                continue;
            }
            $header = $this->secret($path . 'header');
            $targets[$code] = new Target($code, $url, $secret, $header === '' ? null : $header);
        }
        return $targets;
    }

    public function windowMs(): int
    {
        return $this->int('batch/window_ms', 2000, 0);
    }

    public function collapseAfter(): int
    {
        return $this->int('batch/collapse_after', 25, 1);
    }

    /** At most 128: the storefront refuses a batch with more tags (MAX_WEBHOOK_TAGS) as malformed. */
    public function maxTags(): int
    {
        return min(self::STOREFRONT_MAX_TAGS, $this->int('batch/max_tags', 100, 1));
    }

    public function flushAllMinInterval(): int
    {
        return $this->int('batch/flush_all_min_interval', 300, 0);
    }

    public function timeoutSeconds(): int
    {
        return $this->int('http/timeout', 5, 1);
    }

    public function giveUpAfterSeconds(): int
    {
        return $this->int('retry/give_up_after', 24, 1) * 3600;
    }

    private function int(string $path, int $default, int $min): int
    {
        $value = $this->scopeConfig->getValue(self::PREFIX . $path);
        if ($value === null || $value === '' || !is_numeric($value)) {
            return $default;
        }
        return max($min, (int) $value);
    }

    // Values saved in the admin arrive decrypted through config.xml's backend_model; values set with
    // config:set --lock-env may arrive as stored, so an encrypted-looking value is decrypted here.
    private function secret(string $path): string
    {
        $value = trim((string) $this->scopeConfig->getValue($path));
        if ($value !== '' && preg_match('/^\d+:\d+:\S+$/', $value) === 1) {
            $decrypted = $this->encryptor->decrypt($value);
            if ($decrypted !== '') {
                return trim($decrypted);
            }
        }
        return $value;
    }
}
