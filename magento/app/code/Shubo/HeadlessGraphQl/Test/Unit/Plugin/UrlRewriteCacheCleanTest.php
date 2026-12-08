<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Unit\Plugin;

use Magento\Framework\Event\ManagerInterface;
use Magento\Framework\Indexer\CacheContext;
use Magento\UrlRewrite\Model\UrlRewrite;
use Magento\UrlRewrite\Service\V1\Data\UrlRewrite as UrlRewriteData;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use Shubo\HeadlessGraphQl\Model\RewriteChain;
use Shubo\HeadlessGraphQl\Plugin\UrlRewriteCacheClean;

class UrlRewriteCacheCleanTest extends TestCase
{
    private function rewrite(string $type, ?array $orig = null): UrlRewrite
    {
        $rewrite = $this->createStub(UrlRewrite::class);
        $rewrite->method('isEmpty')->willReturn(false);
        $data = ['entity_type' => $type, 'target_path' => 'loop-b', 'request_path' => 'loop-a', 'store_id' => 1];
        $rewrite->method('getData')->willReturnCallback(fn (string $key = '') => $data[$key] ?? null);
        $rewrite->method('getOrigData')->willReturnCallback(
            fn (?string $key = null) => $key === null ? $orig : ($orig[$key] ?? null)
        );
        return $rewrite;
    }

    /** @var list<array{string, list<int>}> */
    private array $cleaned = [];

    private function plugin(array $loops): UrlRewriteCacheClean
    {
        $chain = $this->createStub(RewriteChain::class);
        $chain->method('followRedirects')->willReturnCallback(fn (string $path) => in_array($path, $loops, true)
            ? ['ends' => false, 'rewrite' => null]
            : ['ends' => true, 'rewrite' => $this->createConfiguredStub(UrlRewriteData::class, [
                'getEntityType' => 'product', 'getEntityId' => 42,
            ])]);
        $context = $this->createStub(CacheContext::class);
        $context->method('registerEntities')->willReturnCallback(function (string $tag, array $ids) use ($context) {
            $this->cleaned[] = [$tag, $ids];
            return $context;
        });
        return new UrlRewriteCacheClean(
            $chain,
            $context,
            $this->createStub(ManagerInterface::class),
            $this->createStub(LoggerInterface::class),
            ['product' => 'cat_p']
        );
    }

    public function testCleansWhenTheChainEnds(): void
    {
        $called = false;
        $this->plugin([])->aroundCleanEntitiesCache($this->rewrite('custom'), function () use (&$called) {
            $called = true;
        });
        $this->assertTrue($called);
    }

    public function testSkipsALoop(): void
    {
        $called = false;
        $this->plugin(['loop-b'])->aroundCleanEntitiesCache($this->rewrite('custom'), function () use (&$called) {
            $called = true;
        });
        $this->assertFalse($called);
        $this->assertSame([], $this->cleaned);
    }

    public function testCleansTheEntityOfTheChainThatEndsWhenTheOtherLoops(): void
    {
        $called = false;
        $rewrite = $this->rewrite('custom', ['target_path' => 'old', 'store_id' => 1]);
        $this->plugin(['old'])->aroundCleanEntitiesCache($rewrite, function () use (&$called) {
            $called = true;
        });
        $this->assertFalse($called);
        $this->assertSame([['cat_p', [42]]], $this->cleaned);
    }

    public function testLeavesEntityRewritesAlone(): void
    {
        $called = false;
        $this->plugin(['loop-b'])->aroundCleanEntitiesCache($this->rewrite('product'), function () use (&$called) {
            $called = true;
        });
        $this->assertTrue($called);
    }
}
