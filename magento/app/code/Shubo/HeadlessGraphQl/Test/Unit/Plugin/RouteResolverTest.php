<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Unit\Plugin;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Exception\GraphQlNoSuchEntityException;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
use Magento\UrlRewriteGraphQl\Model\Resolver\EntityUrl;
use Magento\UrlRewriteGraphQl\Model\Resolver\Route;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use Shubo\HeadlessGraphQl\Model\RewriteChain;
use Shubo\HeadlessGraphQl\Model\StorePages;
use Shubo\HeadlessGraphQl\Plugin\RouteResolver;

class RouteResolverTest extends TestCase
{
    private function plugin(bool $endsWithinLimit = true, array $config = []): RouteResolver
    {
        $chain = $this->createStub(RewriteChain::class);
        $chain->method('endsWithinLimit')->willReturn($endsWithinLimit);
        $scopeConfig = $this->createStub(ScopeConfigInterface::class);
        $scopeConfig->method('getValue')->willReturnCallback(fn (string $path) => $config[$path] ?? null);
        return new RouteResolver($chain, new StorePages($scopeConfig), $this->createStub(LoggerInterface::class));
    }

    private function context(): object
    {
        $store = new class {
            public function getId(): int
            {
                return 1;
            }
        };
        $attributes = new class($store) {
            public function __construct(private readonly object $store)
            {
            }

            public function getStore(): object
            {
                return $this->store;
            }
        };
        return new class($attributes) {
            public function __construct(private readonly object $attributes)
            {
            }

            public function getExtensionAttributes(): object
            {
                return $this->attributes;
            }
        };
    }

    private function resolve(RouteResolver $plugin, string $url, mixed $answer, string $subject = Route::class): mixed
    {
        return $plugin->aroundResolve(
            $this->createStub($subject),
            fn () => $answer,
            $this->createStub(Field::class),
            $this->context(),
            $this->createStub(ResolveInfo::class),
            null,
            ['url' => $url]
        );
    }

    private static function cmsPage(string $identifier, int $id, int $redirect = 0): array
    {
        return ['type' => 'CMS_PAGE', 'identifier' => $identifier, 'page_id' => $id,
            'redirect_code' => $redirect, 'relative_url' => $identifier];
    }

    public function testLoopAnswersNoSuchEntity(): void
    {
        $this->expectException(GraphQlNoSuchEntityException::class);
        $this->resolve($this->plugin(false), 'loop-a', ['type' => 'PRODUCT']);
    }

    public function testLoopAnswersNoSuchEntityForUrlResolverToo(): void
    {
        $this->expectException(GraphQlNoSuchEntityException::class);
        $this->resolve($this->plugin(false), 'loop-a', ['type' => 'PRODUCT'], EntityUrl::class);
    }

    public function testOtherAnswersPassThrough(): void
    {
        $product = ['type' => 'PRODUCT', 'redirect_code' => 0, 'relative_url' => 'dress'];
        $this->assertSame($product, $this->resolve($this->plugin(), 'dress', $product));
        $this->assertNull($this->resolve($this->plugin(), 'nowhere', null));
        $about = self::cmsPage('about-us', 3);
        $config = ['web/default/cms_home_page' => 'home', 'web/default/cms_no_route' => 'no-route'];
        $this->assertSame($about, $this->resolve($this->plugin(true, $config), 'about-us', $about));
    }

    public function testTheStores404PageIsNotFound(): void
    {
        $plugin = $this->plugin(true, ['web/default/cms_no_route' => 'no-route']);
        $this->assertNull($this->resolve($plugin, 'no-route', self::cmsPage('no-route', 1)));
        $this->assertNull($this->resolve($plugin, 'old-404', self::cmsPage('no-route', 1, 301)));
    }

    public function testAnIdentifierWithAnotherPageIdIsNotTheConfiguredPage(): void
    {
        $page = self::cmsPage('no-route', 7);
        $plugin = $this->plugin(true, ['web/default/cms_no_route' => 'no-route|1']);
        $this->assertSame($page, $this->resolve($plugin, 'no-route', $page));
    }

    public function testTheHomePagesOwnPathRedirectsToTheRoot(): void
    {
        $plugin = $this->plugin(true, ['web/default/cms_home_page' => 'home|2']);
        $result = $this->resolve($plugin, 'home', self::cmsPage('home', 2));
        $this->assertSame(301, $result['redirect_code']);
        $this->assertSame('', $result['relative_url']);
        $kept = $this->resolve($plugin, 'old-home', self::cmsPage('home', 2, 302));
        $this->assertSame(302, $kept['redirect_code']);
        $this->assertSame('', $kept['relative_url']);
    }

    public function testTheRootIsTheHomePage(): void
    {
        $page = self::cmsPage('home', 2);
        $this->assertSame($page, $this->resolve($this->plugin(true, ['web/default/cms_home_page' => 'home']), '/', $page));
    }

    public function testUrlResolverAnswersAreNotRewritten(): void
    {
        $answer = ['type' => 'CMS_PAGE', 'id' => 1, 'redirect_code' => 0, 'relative_url' => 'no-route'];
        $plugin = $this->plugin(true, ['web/default/cms_no_route' => 'no-route']);
        $this->assertSame($answer, $this->resolve($plugin, 'no-route', $answer, EntityUrl::class));
    }
}
