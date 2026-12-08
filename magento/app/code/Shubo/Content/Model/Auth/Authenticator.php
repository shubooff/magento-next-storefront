<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Auth;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\Encryption\EncryptorInterface;
use Magento\Framework\Webapi\Exception as WebapiException;
use Magento\User\Model\User;
use Magento\User\Model\UserFactory;
use Psr\Log\LoggerInterface;

/**
 * The editor's REST calls: the storefront's signature (400 when wrong or outside the window), then a live
 * session of an active admin (401 otherwise; the storefront then clears its cookie). Permissions are the
 * document service's (403). Spec 04, section 5, steps 4 and 5.
 */
class Authenticator
{
    public const CONFIG_SECRET = 'shubo_content/editor/hmac_secret';

    public function __construct(
        private readonly ScopeConfigInterface $config,
        private readonly RequestSignature $signature,
        private readonly EditorSessions $sessions,
        private readonly UserFactory $userFactory,
        private readonly EncryptorInterface $encryptor,
        private readonly LoggerInterface $logger
    ) {
    }

    /**
     * @throws WebapiException 400 or 401
     */
    public function authenticate(SignedRequest $request, ?int $now = null): User
    {
        $this->verifySignature($request, $now);
        $session = $this->sessions->find($request->sessionToken, $now ?? time());
        if ($session === null) {
            throw $this->expired();
        }
        return $this->activeAdmin($session['admin_user_id'], $now);
    }

    /**
     * The admin, if the account exists, is active and is not locked after failed sign-ins.
     *
     * @throws WebapiException 401
     */
    public function activeAdmin(int $adminUserId, ?int $now = null): User
    {
        $user = $this->userFactory->create()->load($adminUserId);
        if (!$user->getId() || !(int) $user->getIsActive() || $this->isLocked($user, $now ?? time())) {
            throw $this->expired();
        }
        return $user;
    }

    /**
     * @throws WebapiException 400
     */
    public function verifySignature(SignedRequest $request, ?int $now = null): void
    {
        $secret = $this->secret();
        if (strlen($secret) < RequestSignature::MIN_SECRET_LENGTH) {
            $this->logger->error(sprintf(
                'Shubo_Content: an editor call arrived, but %s is %s; it needs at least %d characters.',
                self::CONFIG_SECRET,
                $secret === '' ? 'not set' : 'too short',
                RequestSignature::MIN_SECRET_LENGTH
            ));
        }
        if (!$this->signature->verify($secret, $request, $now ?? time())) {
            throw new WebapiException(
                __('The request signature or its timestamp was rejected.'),
                0,
                WebapiException::HTTP_BAD_REQUEST
            );
        }
    }

    /**
     * Values saved in the admin arrive decrypted through config.xml's backend model; values set with config:set
     * --lock-env may arrive as stored, so an encrypted-looking value is decrypted here (as Shubo_NextCache does).
     */
    private function secret(): string
    {
        $value = trim((string) $this->config->getValue(self::CONFIG_SECRET));
        if ($value !== '' && preg_match('/^\d+:\d+:\S+$/', $value) === 1) {
            $decrypted = trim($this->encryptor->decrypt($value));
            if ($decrypted !== '') {
                return $decrypted;
            }
        }
        return $value;
    }

    /** Locked after failed sign-ins (`lock_expires` in the future): the admin could not sign in either. */
    private function isLocked(User $user, int $now): bool
    {
        $until = (string) $user->getLockExpires();
        return $until !== '' && strtotime($until . ' UTC') > $now;
    }

    private function expired(): WebapiException
    {
        return new WebapiException(
            __('The editor session has expired. Open the editor again from Magento admin.'),
            0,
            WebapiException::HTTP_UNAUTHORIZED
        );
    }
}
