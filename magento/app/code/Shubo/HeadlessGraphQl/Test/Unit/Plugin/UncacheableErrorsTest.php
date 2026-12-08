<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Unit\Plugin;

use Magento\Framework\GraphQl\Query\QueryProcessor;
use Magento\GraphQlCache\Model\CacheableQuery;
use PHPUnit\Framework\TestCase;
use Shubo\HeadlessGraphQl\Plugin\UncacheableErrors;

class UncacheableErrorsTest extends TestCase
{
    private function afterProcess(CacheableQuery $query, array $result): array
    {
        return (new UncacheableErrors($query))->afterProcess($this->createStub(QueryProcessor::class), $result);
    }

    private function taggedQuery(): CacheableQuery
    {
        $query = new CacheableQuery();
        $query->addCacheTags(['cat_c_36']);
        return $query;
    }

    public function testAPartialAnswerWithAnErrorIsNotCached(): void
    {
        $query = $this->taggedQuery();
        $result = [
            'errors' => [['message' => 'Internal server error', 'path' => ['products']]],
            'data' => ['a' => [['uid' => 'MzY=']], 'products' => null],
        ];
        $this->assertSame($result, $this->afterProcess($query, $result));
        $this->assertFalse($query->isCacheable());
        $this->assertFalse($query->shouldPopulateCacheHeadersWithTags());
    }

    public function testANoSuchEntityErrorIsNotCachedEither(): void
    {
        $query = $this->taggedQuery();
        $this->afterProcess($query, [
            'errors' => [['message' => 'missing', 'extensions' => ['category' => 'graphql-no-such-entity']]],
            'data' => ['cmsBlocks' => ['items' => [null]]],
        ]);
        $this->assertFalse($query->isCacheable());
    }

    public function testAnAnswerWithoutErrorsKeepsItsCacheability(): void
    {
        $query = $this->taggedQuery();
        $this->afterProcess($query, ['data' => ['a' => []]]);
        $this->assertTrue($query->shouldPopulateCacheHeadersWithTags());

        $empty = $this->taggedQuery();
        $this->afterProcess($empty, ['errors' => [], 'data' => ['a' => []]]);
        $this->assertTrue($empty->shouldPopulateCacheHeadersWithTags());
    }

    public function testItNeverMakesAnUncacheableQueryCacheable(): void
    {
        $query = $this->taggedQuery();
        $query->setCacheValidity(false);
        $this->afterProcess($query, ['data' => ['a' => []]]);
        $this->assertFalse($query->isCacheable());
    }
}
