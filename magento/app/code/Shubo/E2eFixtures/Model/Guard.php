<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\Encryption\EncryptorInterface;
use Magento\Framework\Exception\AuthorizationException;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\Webapi\Rest\Request;

/**
 * The control routes' token check. Not Authorization: Bearer, which Magento's web API reads as its own token.
 */
class Guard
{
    public const HEADER = 'X-E2E-Token';
    public const CONFIG_PATH = 'shubo_e2efixtures/control/token';
    public const MIN_LENGTH = 32;

    public function __construct(
        private readonly ScopeConfigInterface $scopeConfig,
        private readonly EncryptorInterface $encryptor,
        private readonly Request $request
    ) {
    }

    /**
     * @throws NoSuchEntityException while no token of at least 32 characters is configured (HTTP 404)
     * @throws AuthorizationException when the header is missing or wrong (HTTP 401)
     */
    public function check(): void
    {
        self::verify($this->token(), (string) ($this->request->getHeader(self::HEADER) ?: ''));
    }

    // config:set runs the field's Encrypted backend, so env.php holds the token encrypted.
    private function token(): string
    {
        $value = trim((string) $this->scopeConfig->getValue(self::CONFIG_PATH));
        if ($value !== '' && preg_match('/^\d+:\d+:\S+$/', $value) === 1) {
            return trim($this->encryptor->decrypt($value));
        }
        return $value;
    }

    public static function verify(string $configured, string $given): void
    {
        if (strlen($configured) < self::MIN_LENGTH) {
            throw new NoSuchEntityException(__('Not found.'));
        }
        if (!hash_equals($configured, $given)) {
            throw new AuthorizationException(__('A valid %1 header is required.', self::HEADER));
        }
    }
}
