<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\ObjectManagerInterface;
use Magento\Framework\Webapi\Exception as WebapiException;
use Magento\Framework\Webapi\Rest\Request;
use Magento\Store\Model\StoreManagerInterface;
use Magento\Store\Test\Fixture\Store as StoreFixture;
use Magento\TestFramework\Helper\Bootstrap;
use Magento\User\Model\User;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Model\Auth\EditorSessions;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Model\Rest\EditorSession;
use Shubo\Content\Test\Integration\Support\ContentFixtures;

/**
 * The entry code and its exchange (spec 04, section 5, steps 1 and 2): a code starts one session, once; it lives 60
 * seconds; the exchange re-checks the signature, the admin and the permission.
 *
 * @magentoDbIsolation enabled
 */
class EditorEntryTest extends TestCase
{
    private const PATH = '/rest/V1/shubo-content/editor-session/exchange';

    private ObjectManagerInterface $om;
    private ContentFixtures $fixtures;
    private EditorSessions $sessions;

    protected function setUp(): void
    {
        $this->om = Bootstrap::getObjectManager();
        $this->fixtures = new ContentFixtures();
        $this->sessions = $this->om->get(EditorSessions::class);
    }

    public function testACodeStartsASessionForItsAdminAndStoreView(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $page = (int) $this->fixtures->page()->getId();
        $code = $this->sessions->createCode((int) $admin->getId(), EntityType::Page, $page, 1);

        $started = $this->exchange($code);

        $this->assertMatchesRegularExpression('/^[0-9a-f]{64}$/', $started->getToken());
        $this->assertSame('default', $started->getStoreCode());
        $this->assertSame('cms-page', $started->getEntityType());
        $this->assertSame($page, $started->getEntityId());
        $this->assertEqualsWithDelta(time() + EditorSessions::SESSION_LIFETIME, $started->getExpiresAt(), 5);
        $this->assertSame(
            ['cms-page:edit', 'cms-page:publish', 'cms-page:restore', 'cms-block:edit', 'cms-block:publish', 'cms-block:restore'],
            $started->getPermissions()
        );
        $session = $this->sessions->find($started->getToken());
        $this->assertNotNull($session);
        $this->assertSame((int) $admin->getId(), $session['admin_user_id']);
        $this->assertSame(1, $session['store_id']);
    }

    public function testACodeWorksOnlyOnce(): void
    {
        $code = $this->codeFor($this->fixtures->admin(ContentFixtures::ALL));
        $this->exchange($code);

        $this->assertExchangeFails($code, 401);
    }

    public function testACodeExpiresAfterSixtySeconds(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $page = (int) $this->fixtures->page()->getId();
        $code = $this->sessions->createCode((int) $admin->getId(), EntityType::Page, $page, 1, time() - 61);

        $this->assertExchangeFails($code, 401);
        $this->assertNull($this->sessions->takeCode($code), 'The expired code was removed by the attempt.');
    }

    public function testAnUnknownOrMalformedCodeIsRefused(): void
    {
        $this->assertExchangeFails(str_repeat('a', 64), 401);
        $this->assertExchangeFails('not-a-code', 401);
    }

    public function testASessionTokenIsNotAnEntryCode(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $token = $this->sessions->create((int) $admin->getId(), 1);

        $this->assertExchangeFails($token, 401);
        $this->assertNotNull($this->sessions->find($token), 'The session is untouched.');
    }

    public function testABadSignatureLeavesTheCodeUnused(): void
    {
        $code = $this->codeFor($this->fixtures->admin(ContentFixtures::ALL));
        $request = $this->request($code);
        $request->getHeaders()->removeHeader($request->getHeaders()->get('X-Shubo-Signature'));
        try {
            $this->api($request)->exchange($code);
            $this->fail('An unsigned exchange succeeded.');
        } catch (WebapiException $e) {
            $this->assertSame(400, $e->getHttpCode());
        }

        $this->assertNotEmpty($this->exchange($code)->getToken(), 'A signed exchange still works.');
    }

    public function testAnAdminWhoMayNotEditThatKindIsRefusedAndTheCodeIsUsedUp(): void
    {
        $admin = $this->fixtures->admin(['Shubo_Content::page_edit']);
        $block = (int) $this->fixtures->block()->getId();
        $code = $this->sessions->createCode((int) $admin->getId(), EntityType::Block, $block, 1);

        $this->assertExchangeFails($code, 403);
        $this->assertExchangeFails($code, 401);
    }

    public function testThePermissionsAreWhatTheRoleAllows(): void
    {
        $admin = $this->fixtures->admin(['Shubo_Content::page_edit', 'Shubo_Content::page_publish']);
        $this->assertSame(['cms-page:edit', 'cms-page:publish'], $this->exchange($this->codeFor($admin))->getPermissions());
    }

    public function testAnInactiveAdminIsRefused(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL, false);
        $this->assertExchangeFails($this->codeFor($admin), 401);
    }

    public function testADeletedPageIsNotFound(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $page = $this->fixtures->page();
        $code = $this->sessions->createCode((int) $admin->getId(), EntityType::Page, (int) $page->getId(), 1);
        $page->delete();

        $this->expectException(NoSuchEntityException::class);
        $this->exchange($code);
    }

    public function testACodeForAnotherStoreViewStartsNoSession(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $page = (int) $this->fixtures->page()->getId();
        $code = $this->sessions->createCode((int) $admin->getId(), EntityType::Page, $page, 2);

        $this->assertExchangeFails($code, 409);
        $this->assertExchangeFails($code, 401);
    }

    /**
     * @magentoDbIsolation disabled
     */
    public function testAPageNoLongerInTheCodesStoreViewIsNotFound(): void
    {
        $store = $this->om->get(StoreFixture::class)->apply([]);
        $this->om->get(StoreManagerInterface::class)->reinitStores();
        $page = $this->fixtures->page();
        try {
            // The test framework's own administrator: nothing created here outlives the test.
            $admin = $this->om->create(User::class)->loadByUsername(\Magento\TestFramework\Bootstrap::ADMIN_NAME);
            $code = $this->sessions->createCode((int) $admin->getId(), EntityType::Page, (int) $page->getId(), 1);
            $page->setStoreId([(int) $store->getId()])->setStores([(int) $store->getId()])->save();

            $this->expectException(NoSuchEntityException::class);
            $this->exchange($code);
        } finally {
            // Deletes outside the admin area need the secure-area flag.
            $registry = $this->om->get(\Magento\Framework\Registry::class);
            $registry->unregister('isSecureArea');
            $registry->register('isSecureArea', true);
            try {
                $page->delete();
                $this->om->get(StoreFixture::class)->revert($store);
            } finally {
                $registry->unregister('isSecureArea');
                $this->om->get(StoreManagerInterface::class)->reinitStores();
            }
        }
    }

    public function testExpiredCodesArePurged(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $page = (int) $this->fixtures->page()->getId();
        $old = $this->sessions->createCode((int) $admin->getId(), EntityType::Page, $page, 1, time() - 120);
        $live = $this->sessions->createCode((int) $admin->getId(), EntityType::Page, $page, 1);

        $this->assertGreaterThanOrEqual(1, $this->sessions->purgeExpired());
        $this->assertNull($this->sessions->takeCode($old));
        $this->assertNotNull($this->sessions->takeCode($live));
    }

    private function codeFor(User $admin): string
    {
        $page = (int) $this->fixtures->page()->getId();
        return $this->sessions->createCode((int) $admin->getId(), EntityType::Page, $page, 1);
    }

    private function exchange(string $code): \Shubo\Content\Api\Data\EditorSessionStartedInterface
    {
        return $this->api($this->request($code))->exchange($code);
    }

    private function assertExchangeFails(string $code, int $status): void
    {
        try {
            $this->exchange($code);
            $this->fail("The exchange succeeded; expected $status.");
        } catch (WebapiException $e) {
            $this->assertSame($status, $e->getHttpCode());
        }
    }

    private function api(Request $request): EditorSession
    {
        return $this->om->create(EditorSession::class, [
            'request' => $request,
            'authenticator' => AuthenticatorTest::authenticator(AuthenticatorTest::SECRET),
        ]);
    }

    private function request(string $code): Request
    {
        $body = json_encode(['code' => $code], JSON_THROW_ON_ERROR);
        $signed = AuthenticatorTest::signed('', 'POST', self::PATH, $body);
        $request = $this->om->create(Request::class);
        $request->setMethod('POST');
        $request->setRequestUri(self::PATH);
        $request->setContent($body);
        $request->getHeaders()->addHeaders([
            'X-Shubo-Timestamp' => $signed->timestamp,
            'X-Shubo-Signature' => $signed->signature,
        ]);
        return $request;
    }
}
