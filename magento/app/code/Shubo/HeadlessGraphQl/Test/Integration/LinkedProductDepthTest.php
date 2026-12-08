<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Integration;

use Laminas\Http\Headers;
use Magento\Framework\App\Request\Http;
use Magento\GraphQl\Controller\GraphQl;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\HeadlessGraphQl\Model\LinkedProductDepth;

/**
 * The linked-product depth limit (#149) through Magento's GraphQL controller, so the plugin's wiring in
 * the graphql area is what is tested. The test database has no catalogue: without the rule these
 * documents would answer empty data, not an error.
 *
 * @magentoAppArea graphql
 */
class LinkedProductDepthTest extends TestCase
{
    /**
     * @return array{data?: array<string, mixed>, errors?: list<array<string, mixed>>}
     */
    private function query(string $query): array
    {
        $objectManager = Bootstrap::getObjectManager();
        $request = $objectManager->create(Http::class);
        $request->setPathInfo('/graphql');
        $request->setMethod('POST');
        $request->setContent(json_encode(['query' => $query]));
        $request->setHeaders($objectManager->create(Headers::class)->addHeaders(['Content-Type' => 'application/json']));
        $response = $objectManager->create(GraphQl::class)->dispatch($request);
        return json_decode((string) $response->getContent(), true);
    }

    private static function products(string $field, int $levels): string
    {
        return '{ products(search: "dress", pageSize: 1) { items { sku '
            . str_repeat("$field { ", $levels) . 'sku' . str_repeat(' }', $levels) . ' } } }';
    }

    public function testTheIssuesSeventeenLevelsAnswerAGraphQlError(): void
    {
        $output = $this->query(self::products('related_products', 17));
        $this->assertArrayNotHasKey('data', $output);
        $this->assertSame(LinkedProductDepth::errorMessage(2, 17), $output['errors'][0]['message'] ?? null);
    }

    public function testTwoLevelsAreAllowed(): void
    {
        $output = $this->query(self::products('related_products', 2));
        $this->assertArrayNotHasKey('errors', $output, json_encode($output));
        $this->assertArrayHasKey('products', $output['data']);
    }
}
