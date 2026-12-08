<?php
declare(strict_types=1);

namespace Shubo\NextCache\Test\Unit\Model;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Shubo\NextCache\Model\TagRules;

class TagRulesTest extends TestCase
{
    public static function accepted(): array
    {
        return array_map(static fn ($t) => [$t], [
            'cat_p', 'cat_p_12', 'cat_c', 'cat_c_3', 'cat_c_p', 'cat_c_p_3', 'cms_p', 'cms_p_4', 'cms_b',
            'cms_b_7', 'cms_b_Footer-Links', 'gql_store_config', 'gql_store_config_1', 'gql_currency',
            'gql_country', 'store', 'store_group', 'website', 'nav:default', '*',
        ]);
    }

    public static function rejected(): array
    {
        return array_map(static fn ($t) => [$t], [
            '', 'BLOCK_HTML', 'FPC', 'CONFIG', 'EAV_ATTRIBUTE', 'cat_p_new', 'cat_p_0', 'rss_p_new',
            'review_block', 'gql_media_gallery', 'cat_p_12x', 'cms_p_abc', 'nav:', str_repeat('a', 301),
        ]);
    }

    #[DataProvider('accepted')]
    public function testAccepts(string $tag): void
    {
        self::assertTrue(TagRules::accepts($tag));
    }

    #[DataProvider('rejected')]
    public function testRejects(string $tag): void
    {
        self::assertFalse(TagRules::accepts($tag));
    }

    public function testImmediateOnlyForIndividualCmsAndConfigTags(): void
    {
        foreach (['cms_p_4', 'cms_b_7', 'cms_b_footer', 'gql_store_config_1', 'gql_currency', 'store'] as $tag) {
            self::assertTrue(TagRules::isImmediate($tag), $tag);
        }
        foreach (['cms_p', 'cms_b', 'cat_p_1', 'cat_c_1', 'cat_p', '*', 'nav:default'] as $tag) {
            self::assertFalse(TagRules::isImmediate($tag), $tag);
        }
    }

    public function testFamilies(): void
    {
        self::assertSame('cat_p', TagRules::family('cat_p_1'));
        self::assertSame('cat_p', TagRules::family('sku:sh-1'));
        self::assertSame('cat_c', TagRules::family('cat_c_p_4'));
        self::assertSame('cat_c', TagRules::family('cat_c'));
        self::assertSame('cms_b', TagRules::family('cms_b_footer'));
        self::assertNull(TagRules::family('gql_store_config_1'));
        self::assertNull(TagRules::family('nav:default'));
    }

    public function testNormalisesLikeTheStorefront(): void
    {
        self::assertSame('sh-123', TagRules::normalise(" SH-123\t"));
        self::assertSame('ärmel', TagRules::normalise('ÄRMEL'));
    }
}
