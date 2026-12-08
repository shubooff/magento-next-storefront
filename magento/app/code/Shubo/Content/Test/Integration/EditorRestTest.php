<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\Webapi\Exception as WebapiException;
use Magento\Framework\Webapi\Rest\Request;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Model\Auth\EditorSessions;
use Shubo\Content\Model\CmsEntities;
use Shubo\Content\Model\DocumentService;
use Shubo\Content\Model\Rest\EditorDocument;
use Shubo\Content\Model\Rest\EditorSession;
use Shubo\Content\Test\Integration\Support\ContentFixtures;
use Shubo\Content\Test\Integration\Support\RecordingEventManager;

/**
 * The REST classes behind spec 04 section 3.3's routes: they authenticate first and answer the service's refusals
 * with the codes of section 5, step 5. Called directly with a signed request object; the routes over HTTP are
 * checked by hand (STATUS session log) and by P3-4's storefront client.
 *
 * @magentoDbIsolation enabled
 */
class EditorRestTest extends TestCase
{
    private ContentFixtures $fixtures;

    protected function setUp(): void
    {
        $this->fixtures = new ContentFixtures();
    }

    public function testASignedCallReachesTheService(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $token = Bootstrap::getObjectManager()->get(EditorSessions::class)->create((int) $admin->getId(), 1);
        $id = (int) $this->fixtures->page()->getId();
        $path = "/rest/V1/shubo-content/document/cms-page/$id/draft";
        $body = json_encode(['json' => ContentFixtures::tree('Hi'), 'lock_version' => 0], JSON_THROW_ON_ERROR);

        $saved = $this->api($this->request('PUT', $path, $body, $token))->saveDraft('cms-page', $id, ContentFixtures::tree('Hi'), 0);
        $this->assertSame(1, $saved->getLockVersion());

        $document = $this->api($this->request('GET', "/rest/V1/shubo-content/document/cms-page/$id", '', $token))->get('cms-page', $id);
        $this->assertSame(ContentFixtures::tree('Hi'), $document->getJson());
    }

    public function testAStaleLockIsA409WithTheCurrentLockVersion(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $token = Bootstrap::getObjectManager()->get(EditorSessions::class)->create((int) $admin->getId(), 1);
        $id = (int) $this->fixtures->page()->getId();
        $path = "/rest/V1/shubo-content/document/cms-page/$id/draft";
        $this->api($this->request('PUT', $path, 'a', $token))->saveDraft('cms-page', $id, ContentFixtures::tree('A'), 0);
        $this->api($this->request('PUT', $path, 'b', $token))->saveDraft('cms-page', $id, ContentFixtures::tree('B'), 1);

        try {
            $this->api($this->request('PUT', $path, 'c', $token))->saveDraft('cms-page', $id, ContentFixtures::tree('C'), 1);
            $this->fail('A stale save succeeded.');
        } catch (WebapiException $e) {
            $this->assertSame(409, $e->getHttpCode());
            $this->assertSame(['lock_version' => 2], $e->getDetails(), 'Rendered as the error body\'s "parameters".');
        }
    }

    public function testAMissingPermissionIsA403AndTheSessionStays(): void
    {
        $admin = $this->fixtures->admin(['Shubo_Content::page_edit']);
        $token = Bootstrap::getObjectManager()->get(EditorSessions::class)->create((int) $admin->getId(), 1);
        $id = (int) $this->fixtures->page()->getId();
        $path = "/rest/V1/shubo-content/document/cms-page/$id/publish";
        try {
            $this->api($this->request('POST', $path, '{}', $token))->publish('cms-page', $id, 0);
            $this->fail('Publishing without the permission succeeded.');
        } catch (WebapiException $e) {
            $this->assertSame(403, $e->getHttpCode());
        }
        $this->assertNotNull(Bootstrap::getObjectManager()->get(EditorSessions::class)->find($token));
    }

    public function testAnUnsignedCallNeverReachesTheService(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $token = Bootstrap::getObjectManager()->get(EditorSessions::class)->create((int) $admin->getId(), 1);
        $request = $this->request('GET', '/rest/V1/shubo-content/document/cms-block/1', '', $token);
        $request->getHeaders()->removeHeader($request->getHeaders()->get('X-Shubo-Signature'));
        try {
            $this->api($request)->get('cms-block', 1);
            $this->fail('An unsigned call was answered.');
        } catch (WebapiException $e) {
            $this->assertSame(400, $e->getHttpCode());
        }
    }

    public function testAnUnknownTypeIsNotFound(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $token = Bootstrap::getObjectManager()->get(EditorSessions::class)->create((int) $admin->getId(), 1);
        $this->expectException(NoSuchEntityException::class);
        $this->api($this->request('GET', '/rest/V1/shubo-content/document/product/1', '', $token))->get('product', 1);
    }

    public function testRevokingEndsTheSession(): void
    {
        $admin = $this->fixtures->admin(ContentFixtures::ALL);
        $sessions = Bootstrap::getObjectManager()->get(EditorSessions::class);
        $token = $sessions->create((int) $admin->getId(), 1);
        $request = $this->request('DELETE', '/rest/V1/shubo-content/editor-session', '', $token);
        $api = Bootstrap::getObjectManager()->create(EditorSession::class, [
            'request' => $request,
            'authenticator' => AuthenticatorTest::authenticator(AuthenticatorTest::SECRET),
        ]);

        $this->assertTrue($api->revoke());
        $this->assertTrue($api->revoke(), 'Revoking twice is fine.');
        $this->assertNull($sessions->find($token));
    }

    private function api(Request $request): EditorDocument
    {
        $om = Bootstrap::getObjectManager();
        $entities = $om->create(CmsEntities::class, ['eventManager' => new RecordingEventManager()]);
        return $om->create(EditorDocument::class, [
            'request' => $request,
            'authenticator' => AuthenticatorTest::authenticator(AuthenticatorTest::SECRET),
            'documents' => $om->create(DocumentService::class, ['entities' => $entities]),
        ]);
    }

    private function request(string $method, string $path, string $body, string $token): Request
    {
        $signed = AuthenticatorTest::signed($token, $method, $path, $body);
        $request = Bootstrap::getObjectManager()->create(Request::class);
        $request->setMethod($method);
        $request->setRequestUri($path);
        $request->setContent($body);
        $request->getHeaders()->addHeaders([
            'X-Shubo-Timestamp' => $signed->timestamp,
            'X-Shubo-Signature' => $signed->signature,
            'X-Shubo-Editor-Session' => $token,
        ]);
        return $request;
    }
}
