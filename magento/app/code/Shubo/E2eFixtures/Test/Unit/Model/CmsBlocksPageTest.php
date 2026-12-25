<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Test\Unit\Model;

use PHPUnit\Framework\TestCase;
use Shubo\E2eFixtures\Model\CmsBlocksPage;
use Shubo\E2eFixtures\Model\Definition;

/**
 * The template of `e2e-cms-blocks` (task P3-6): one block of each storefront type, unique block IDs (slots included),
 * and references written only as the markers the installer fills in.
 */
class CmsBlocksPageTest extends TestCase
{
    private const TYPES = ['Hero', 'RichText', 'MediaText', 'ProductCarousel', 'ProductGrid', 'CategoryTiles',
        'SpecTable', 'Banner', 'UspBar', 'Faq', 'Video', 'Columns', 'BrandStrip',
        'Image', 'Promo', 'LinkList', 'Notice'];

    public function testItHoldsEveryBlockTypeWithUniqueIds(): void
    {
        $blocks = $this->blocks(CmsBlocksPage::template()['content']);
        $types = array_values(array_unique(array_column($blocks, 'type')));
        sort($types);
        $expected = self::TYPES;
        sort($expected);
        $this->assertSame($expected, $types);
        $ids = array_map(fn (array $block): string => $block['props']['id'], $blocks);
        $this->assertSame($ids, array_values(array_unique($ids)));
        $this->assertNotContains(CmsBlocksPage::IDENTIFIER, array_keys(Definition::CMS_PAGES));
    }

    public function testReferencesAreMarkersOrTheMissingProduct(): void
    {
        $json = Definition::cmsJson(CmsBlocksPage::template());
        $this->assertSame(7, substr_count($json, '"@product"'));
        $this->assertSame(6, substr_count($json, '"@category"'));
        $this->assertSame(2, substr_count($json, '"@cms"'));
        $this->assertStringContainsString('"sku":"E2E-NO-SUCH-SKU"', $json);
    }

    public function testItHoldsAnExampleOfEachBlockOption(): void
    {
        $props = [];
        foreach ($this->blocks(CmsBlocksPage::template()['content']) as $block) {
            $props[$block['props']['id']] = $block['props'];
        }
        $this->assertSame('end', $props['acc-hero']['wordsSide']);
        $this->assertSame(5, $props['acc-carousel']['perRow']);
        $this->assertSame(3, $props['acc-grid-category']['perRow']);
        $this->assertSame(['l', 'center'], [$props['acc-columns']['gap'], $props['acc-columns']['align']]);
        $this->assertSame(
            ['acc-video' => 'linen-film', 'acc-column-start' => 'left-column'],
            array_filter(array_map(fn (array $block): ?string => $block['anchor'] ?? null, $props))
        );
    }

    /**
     * @param list<array<string, mixed>> $content
     * @return list<array<string, mixed>>
     */
    private function blocks(array $content): array
    {
        $all = [];
        foreach ($content as $block) {
            $all[] = $block;
            foreach (['first', 'second', 'third'] as $slot) {
                $all = [...$all, ...$this->blocks($block['props'][$slot] ?? [])];
            }
        }
        return $all;
    }
}
