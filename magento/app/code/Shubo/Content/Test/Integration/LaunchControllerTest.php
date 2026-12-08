<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\Cms\Test\Fixture\Page as PageFixture;
use Magento\TestFramework\TestCase\AbstractBackendController;
use Shubo\Content\Model\Auth\EditorSessions;

/**
 * "Edit visually" through the admin router, with an admin session (two-factor authentication is bypassed by the
 * test framework): the redirect to the storefront's entry URL, and the `…_edit` permission.
 *
 * @magentoAppArea adminhtml
 * @magentoDbIsolation enabled
 */
class LaunchControllerTest extends AbstractBackendController
{
    protected $resource = 'Shubo_Content::page_edit';
    protected $httpMethod = 'GET';

    protected function setUp(): void
    {
        parent::setUp();
        $page = $this->_objectManager->get(PageFixture::class)->apply([]);
        $this->uri = 'backend/shubo_content/editor/launch/type/cms-page/id/' . $page->getId();
    }

    /**
     * @magentoConfigFixture default_store web/secure/base_link_url https://shop.example/
     */
    public function testRedirectsToTheStorefrontWithAOneTimeCode(): void
    {
        $this->dispatch($this->uri);

        $response = $this->getResponse();
        $this->assertSame(302, $response->getHttpResponseCode());
        $location = $response->getHeader('Location')->getFieldValue();
        $this->assertMatchesRegularExpression('#^https://shop\.example/editor/enter\?code=[0-9a-f]{64}$#', $location);
        $this->assertSame('no-store', $response->getHeader('Cache-Control')->getFieldValue());
        $entry = $this->_objectManager->get(EditorSessions::class)->takeCode(substr($location, -64));
        $this->assertSame((int) $this->_auth->getUser()->getId(), $entry['admin_user_id']);
    }

    public function testAnUnknownTypeIsDenied(): void
    {
        $this->dispatch('backend/shubo_content/editor/launch/type/product/id/1');
        $this->assertSame(403, $this->getResponse()->getHttpResponseCode());
    }

    /**
     * @magentoConfigFixture default_store web/secure/base_link_url https://shop.example/
     */
    public function testAMissingPageGoesBackWithAnError(): void
    {
        $this->dispatch('backend/shubo_content/editor/launch/type/cms-page/id/999999');
        $this->assertRedirect($this->stringContains('cms/page/edit/page_id/999999'));
        $this->assertSessionMessages($this->logicalNot($this->isEmpty()));
    }
}
