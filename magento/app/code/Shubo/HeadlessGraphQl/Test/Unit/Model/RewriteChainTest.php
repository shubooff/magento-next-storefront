<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Unit\Model;

use Magento\UrlRewrite\Model\UrlFinderInterface;
use Magento\UrlRewrite\Service\V1\Data\UrlRewrite;
use Magento\UrlRewriteGraphQl\Model\Resolver\UrlRewrite\CustomUrlLocatorInterface;
use PHPUnit\Framework\TestCase;
use Shubo\HeadlessGraphQl\Model\RewriteChain;

class RewriteChainTest extends TestCase
{
    /** @var array<string, string> request path => target path */
    private array $rewrites = [];

    /** @var array<string, int> request path => redirect type, 301 when not listed */
    private array $types = [];

    private function chain(?string $located = null): RewriteChain
    {
        $finder = $this->createStub(UrlFinderInterface::class);
        $finder->method('findOneByData')->willReturnCallback(function (array $data): ?UrlRewrite {
            foreach ($this->rewrites as $request => $target) {
                $match = isset($data[UrlRewrite::REQUEST_PATH])
                    ? $data[UrlRewrite::REQUEST_PATH] === $request
                    : $data[UrlRewrite::TARGET_PATH] === $target;
                if ($match) {
                    return $this->createConfiguredStub(UrlRewrite::class, [
                        'getRequestPath' => $request,
                        'getTargetPath' => $target,
                        'getStoreId' => 1,
                        'getRedirectType' => $this->types[$request] ?? 301,
                    ]);
                }
            }
            return null;
        });
        $locator = $this->createStub(CustomUrlLocatorInterface::class);
        $locator->method('locateUrl')->willReturn($located);
        return new RewriteChain($finder, $locator);
    }

    public function testUnknownUrlEnds(): void
    {
        $this->assertTrue($this->chain()->endsWithinLimit('nowhere', 1));
    }

    public function testEntityUrlEnds(): void
    {
        $this->rewrites = ['dress' => 'catalog/product/view/id/5'];
        $this->assertTrue($this->chain()->endsWithinLimit('/dress', 1));
        $this->assertTrue($this->chain()->endsWithinLimit('catalog/product/view/id/5', 1));
    }

    public function testChainOfRedirectsEnds(): void
    {
        $this->rewrites = ['a' => 'b', 'b' => 'c', 'c' => 'dress', 'dress' => 'catalog/product/view/id/5'];
        $this->assertTrue($this->chain()->endsWithinLimit('a', 1));
    }

    public function testSelfLoopEndsAsCoreDoes(): void
    {
        $this->rewrites = ['a' => 'a'];
        $this->assertTrue($this->chain()->endsWithinLimit('a', 1));
    }

    public function testTwoRewritesPointingAtEachOtherDoNotEnd(): void
    {
        $this->rewrites = ['loop-a' => 'loop-b', 'loop-b' => 'loop-a'];
        $this->assertFalse($this->chain()->endsWithinLimit('loop-a', 1));
        $this->assertFalse($this->chain()->endsWithinLimit('/loop-b?x=1', 1));
    }

    public function testChainLongerThanTheLimitDoesNotEnd(): void
    {
        for ($i = 0; $i <= RewriteChain::MAX_HOPS + 1; $i++) {
            $this->rewrites["r$i"] = 'r' . ($i + 1);
        }
        $this->assertFalse($this->chain()->endsWithinLimit('r0', 1));
    }

    public function testChainOfExactlyTheLimitEnds(): void
    {
        for ($i = 0; $i < RewriteChain::MAX_HOPS; $i++) {
            $this->rewrites["r$i"] = 'r' . ($i + 1);
        }
        $this->rewrites['r' . RewriteChain::MAX_HOPS] = 'catalog/product/view/id/5';
        $this->assertTrue($this->chain()->endsWithinLimit('r0', 1));
    }

    public function testRootGoesThroughTheCustomLocator(): void
    {
        $this->rewrites = ['loop-a' => 'loop-b', 'loop-b' => 'loop-a'];
        $this->assertFalse($this->chain('loop-a')->endsWithinLimit('/', 1));
    }

    public function testSavingWalkEndsAtAnEntityOrAPathWithoutARewrite(): void
    {
        $this->rewrites = ['a' => 'b', 'b' => 'dress', 'dress' => 'catalog/product/view/id/5'];
        $this->types = ['dress' => 0];
        $this->assertTrue($this->chain()->redirectsEndWithinLimit('a', 1));
        $this->assertTrue($this->chain()->redirectsEndWithinLimit('nowhere', 1));
        $this->assertSame('dress', $this->chain()->followRedirects('a', 1)['rewrite']?->getRequestPath());
    }

    public function testSavingWalkDoesNotEndInALoop(): void
    {
        $this->rewrites = ['loop-a' => 'loop-b', 'loop-b' => 'loop-a'];
        $this->assertFalse($this->chain()->redirectsEndWithinLimit('loop-a', 1));
    }

    public function testPath(): void
    {
        $this->assertSame('/', RewriteChain::path('/'));
        $this->assertSame('a/b', RewriteChain::path('/a/b?x=1'));
        $this->assertSame('a', RewriteChain::path('a'));
    }
}
