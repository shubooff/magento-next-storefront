<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Integration;

use Magento\Framework\App\Request\Http;
use Magento\GraphQl\Controller\GraphQl;
use Magento\GraphQlCache\Model\CacheableQuery;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;

/**
 * #234: a GET answer with errors[] is not cacheable, even when another field resolved and added cache tags.
 * Through Magento's GraphQL controller, as a GET; reads the query's cacheability, which core's GraphQlCache
 * plugin turns into the cache headers.
 *
 * @magentoAppArea graphql
 * @magentoAppIsolation enabled
 */
class UncacheableErrorsTest extends TestCase
{
    /**
     * @return array{body: array<string, mixed>, query: CacheableQuery}
     */
    private function get(string $query): array
    {
        $objectManager = Bootstrap::getObjectManager();
        $cacheable = $objectManager->get(CacheableQuery::class);
        $cacheable->_resetState();
        $request = $objectManager->get(Http::class);
        $request->setPathInfo('/graphql');
        $request->setMethod('GET');
        $request->setQueryValue('query', $query);
        $response = $objectManager->create(GraphQl::class)->dispatch($request);
        return ['body' => json_decode((string) $response->getContent(), true), 'query' => $cacheable];
    }

    public function testAnAnswerWithoutErrorsIsCacheableWithItsTags(): void
    {
        ['body' => $body, 'query' => $query] = $this->get('{ storeConfig { store_code } }');
        $this->assertArrayNotHasKey('errors', $body);
        $this->assertTrue($query->shouldPopulateCacheHeadersWithTags());
    }

    public function testAPartialAnswerWithAnErrorIsNotCacheable(): void
    {
        ['body' => $body, 'query' => $query] = $this->get(
            '{ storeConfig { store_code } cmsBlocks(identifiers: ["shubo-it-no-such-block"]) { items { identifier } } }'
        );
        $this->assertNotEmpty($body['errors'] ?? [], json_encode($body));
        $this->assertSame('default', $body['data']['storeConfig']['store_code'] ?? null, json_encode($body));
        $this->assertNotEmpty($query->getCacheTags());
        $this->assertFalse($query->shouldPopulateCacheHeadersWithTags());
    }
}
