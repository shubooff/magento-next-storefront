<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\Webapi\Exception as WebapiException;
use Magento\TestFramework\Helper\Bootstrap;
use Magento\User\Model\ResourceModel\User as UserResource;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Model\Auth\Authenticator;
use Shubo\Content\Model\Auth\EditorSessions;
use Shubo\Content\Model\Auth\RequestSignature;
use Shubo\Content\Model\Auth\SignedRequest;
use Shubo\Content\Test\Integration\Support\ContentFixtures;

/**
 * The signature and session check in front of the editor routes (spec 04, section 5, steps 4 and 5).
 *
 * @magentoDbIsolation enabled
 */
class AuthenticatorTest extends TestCase
{
    public const SECRET = 'integration-editor-secret-0123456789abcdef';
    private const PATH = '/rest/V1/shubo-content/document/cms-page/1';

    private ContentFixtures $fixtures;
    private EditorSessions $sessions;
    private Authenticator $authenticator;

    protected function setUp(): void
    {
        $om = Bootstrap::getObjectManager();
        $this->fixtures = new ContentFixtures();
        $this->sessions = $om->get(EditorSessions::class);
        $this->authenticator = self::authenticator(self::SECRET);
    }

    public static function authenticator(string $secret): Authenticator
    {
        $config = new class ($secret) implements ScopeConfigInterface {
            public function __construct(private readonly string $secret)
            {
            }

            public function getValue($path, $scopeType = ScopeConfigInterface::SCOPE_TYPE_DEFAULT, $scopeCode = null)
            {
                return $path === Authenticator::CONFIG_SECRET ? $this->secret : null;
            }

            public function isSetFlag($path, $scopeType = ScopeConfigInterface::SCOPE_TYPE_DEFAULT, $scopeCode = null)
            {
                return false;
            }
        };
        return Bootstrap::getObjectManager()->create(Authenticator::class, ['config' => $config]);
    }

    public static function signed(string $token, string $method = 'GET', string $path = self::PATH, string $body = '', ?int $at = null): SignedRequest
    {
        $timestamp = (string) ($at ?? time());
        $signature = (new RequestSignature())->sign(self::SECRET, $timestamp, $method, $path, $body);
        return new SignedRequest($method, $path, $body, $timestamp, $signature, $token);
    }

    public function testASignedCallWithALiveSessionActsAsItsAdmin(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $token = $this->sessions->create((int) $admin->getId(), 1);

        $user = $this->authenticator->authenticate(self::signed($token, 'PUT', self::PATH . '/draft', '{"a":1}'));

        $this->assertSame((int) $admin->getId(), (int) $user->getId());
        $this->assertSame(1, $this->sessions->find($token)['store_id']);
    }

    public function testAWrongSignatureOrAnOldTimestampIsABadRequest(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $token = $this->sessions->create((int) $admin->getId(), 1);
        $good = self::signed($token, 'PUT', self::PATH, '{"a":1}');
        $requests = [
            'tampered body' => new SignedRequest('PUT', self::PATH, '{"a":2}', $good->timestamp, $good->signature, $token),
            'other path' => new SignedRequest('PUT', '/rest/V1/shubo-content/document/cms-page/2', '{"a":1}', $good->timestamp, $good->signature, $token),
            'too old' => self::signed($token, 'PUT', self::PATH, '{"a":1}', time() - 61),
            'unsigned' => new SignedRequest('PUT', self::PATH, '{"a":1}', $good->timestamp, '', $token),
        ];
        foreach ($requests as $name => $request) {
            $this->assertHttpCode(400, fn () => $this->authenticator->authenticate($request), $name);
        }
        $this->assertHttpCode(400, fn () => self::authenticator('')->authenticate($good), 'no secret configured');
    }

    public function testNoLiveSessionOrNoActiveAdminIsUnauthorized(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $expired = $this->sessions->create((int) $admin->getId(), 1, time() - EditorSessions::SESSION_LIFETIME - 1);
        $revoked = $this->sessions->create((int) $admin->getId(), 1);
        $this->sessions->revoke($revoked);
        $inactive = $this->fixtures->admin(ContentFixtures::ALL, false);
        $ofInactive = $this->sessions->create((int) $inactive->getId(), 1);

        foreach (['none' => '', 'unknown' => str_repeat('a', 64), 'expired' => $expired, 'revoked' => $revoked, 'inactive admin' => $ofInactive] as $name => $token) {
            $this->assertHttpCode(401, fn () => $this->authenticator->authenticate(self::signed($token)), $name);
        }
    }

    public function testALockedAdminIsUnauthorizedUntilTheLockEnds(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $token = $this->sessions->create((int) $admin->getId(), 1);
        $users = Bootstrap::getObjectManager()->get(UserResource::class);
        $users->lock([(int) $admin->getId()], 0, 600);

        $this->assertHttpCode(401, fn () => $this->authenticator->authenticate(self::signed($token)), 'locked admin');
        $this->assertSame(
            (int) $admin->getId(),
            (int) $this->authenticator->authenticate(self::signed($token, at: time() + 700), time() + 700)->getId(),
            'The lock has ended.'
        );
    }

    public function testDeletingTheAdminEndsTheirSessions(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $token = $this->sessions->create((int) $admin->getId(), 1);
        Bootstrap::getObjectManager()->get(UserResource::class)->delete($admin);

        $this->assertNull($this->sessions->find($token));
        $this->assertHttpCode(401, fn () => $this->authenticator->authenticate(self::signed($token)), 'deleted admin');
    }

    public function testPurgingRemovesOnlyExpiredRows(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $expired = $this->sessions->create((int) $admin->getId(), 1, time() - EditorSessions::SESSION_LIFETIME - 5);
        $live = $this->sessions->create((int) $admin->getId(), 1);

        $this->assertGreaterThanOrEqual(1, $this->sessions->purgeExpired());

        $this->assertNull($this->sessions->find($expired, time() - EditorSessions::SESSION_LIFETIME - 10));
        $this->assertNotNull($this->sessions->find($live));
    }

    private function assertHttpCode(int $code, callable $attempt, string $what): void
    {
        try {
            $attempt();
            $this->fail("$what was accepted");
        } catch (WebapiException $e) {
            $this->assertSame($code, $e->getHttpCode(), $what);
        }
    }
}
