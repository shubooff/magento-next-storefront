<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Unit\Model\Resolver;

use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Exception\GraphQlInputException;
use Magento\Framework\GraphQl\Query\Uid;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
use Magento\Store\Api\Data\GroupInterface;
use Magento\Store\Model\StoreManagerInterface;
use PHPUnit\Framework\TestCase;
use Shubo\HeadlessGraphQl\Model\Resolver\StorefrontUrls;
use Shubo\HeadlessGraphQl\Model\StorefrontUrlList;

class StorefrontUrlsTest extends TestCase
{
    /** @var list<array{storeId: int, root: int, types: list<string>, after: int, limit: int}> */
    private array $calls = [];

    /**
     * @param list<array<string, mixed>> $rows
     */
    private function resolver(array $rows): StorefrontUrls
    {
        $list = $this->createStub(StorefrontUrlList::class);
        $list->method('fetch')->willReturnCallback(function (int $storeId, int $root, array $types, int $after, int $limit) use ($rows) {
            $this->calls[] = ['storeId' => $storeId, 'root' => $root, 'types' => $types, 'after' => $after, 'limit' => $limit];
            return array_slice($rows, 0, $limit);
        });
        $group = $this->createStub(GroupInterface::class);
        $group->method('getRootCategoryId')->willReturn(2);
        $storeManager = $this->createStub(StoreManagerInterface::class);
        $storeManager->method('getGroup')->willReturn($group);
        return new StorefrontUrls($list, $storeManager, new Uid());
    }

    private function context(): object
    {
        $store = new class {
            public function getId(): int
            {
                return 1;
            }

            public function getStoreGroupId(): int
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

    /** @param array<string, mixed> $args */
    private function resolve(StorefrontUrls $resolver, array $args): array
    {
        return $resolver->resolve(
            $this->createStub(Field::class),
            $this->context(),
            $this->createStub(ResolveInfo::class),
            null,
            $args,
        );
    }

    private static function row(int $id, string $type = StorefrontUrlList::PRODUCT, ?string $updated = '2026-11-21 06:42:43'): array
    {
        return [
            'id' => $id,
            'entity_type' => $type,
            'request_path' => "path-$id",
            'entity_id' => $id * 10,
            'updated_at' => $updated,
            'is_home' => false,
        ];
    }

    public function testAskingForOneMoreRowSetsHasMore(): void
    {
        $resolver = $this->resolver([self::row(3), self::row(5), self::row(8)]);
        $page = $this->resolve($resolver, ['page_size' => 2, 'after_id' => 1, 'type' => 'PRODUCT']);
        $this->assertSame(['storeId' => 1, 'root' => 2, 'types' => ['product'], 'after' => 1, 'limit' => 3], $this->calls[0]);
        $this->assertCount(2, $page['items']);
        $this->assertSame(5, $page['last_id']);
        $this->assertTrue($page['has_more']);
    }

    public function testTheLastPage(): void
    {
        $page = $this->resolve($this->resolver([self::row(3)]), ['page_size' => 2]);
        $this->assertSame(3, $page['last_id']);
        $this->assertFalse($page['has_more']);
        $this->assertSame(['product', 'category', 'cms-page'], $this->calls[0]['types']);
    }

    public function testAnEmptyPageHasNoLastId(): void
    {
        $page = $this->resolve($this->resolver([]), []);
        $this->assertSame(['items' => [], 'last_id' => null, 'has_more' => false], $page);
        $this->assertSame(501, $this->calls[0]['limit']);
    }

    public function testAnItemCarriesItsTypeUidAndUtcTime(): void
    {
        $rows = [self::row(4, StorefrontUrlList::CMS_PAGE), self::row(6, StorefrontUrlList::CATEGORY, null)];
        $rows[0]['is_home'] = true;
        $items = $this->resolve($this->resolver($rows), [])['items'];
        $this->assertSame([
            'id' => 4,
            'type' => 'CMS_PAGE',
            'relative_url' => 'path-4',
            'entity_id' => 40,
            'entity_uid' => 'NDA=',
            'updated_at' => '2026-11-21T06:42:43Z',
            'is_home' => true,
        ], $items[0]);
        $this->assertSame('CATEGORY', $items[1]['type']);
        $this->assertNull($items[1]['updated_at']);
    }

    public function testAZeroDateIsNoDate(): void
    {
        $items = $this->resolve($this->resolver([self::row(1, StorefrontUrlList::PRODUCT, '0000-00-00 00:00:00')]), [])['items'];
        $this->assertNull($items[0]['updated_at']);
    }

    /**
     * @return array<string, array{array<string, mixed>}>
     */
    public static function invalidArguments(): array
    {
        return [
            'page size 0' => [['page_size' => 0]],
            'page size 1001' => [['page_size' => 1001]],
            'negative cursor' => [['after_id' => -1]],
            'unknown type' => [['type' => 'CUSTOM']],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('invalidArguments')]
    public function testInvalidArgumentsAreRefused(array $args): void
    {
        $this->expectException(GraphQlInputException::class);
        $this->resolve($this->resolver([self::row(1)]), $args);
    }
}
