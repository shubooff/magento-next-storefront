<?php
declare(strict_types=1);

namespace Shubo\NextCache\Test\Unit\Model;

use PHPUnit\Framework\TestCase;
use Shubo\NextCache\Model\Batch;
use Shubo\NextCache\Model\BatchPlanner;

class BatchPlannerTest extends TestCase
{
    private const STORES = [1 => 'default', 2 => 'second'];

    private BatchPlanner $planner;

    protected function setUp(): void
    {
        $this->planner = new BatchPlanner();
    }

    private static function rows(array $tags, bool $immediate = false, int $ms = 1000): array
    {
        return array_map(static fn (string $t): array => ['tag' => $t, 'immediate' => $immediate, 'queued_ms' => $ms], $tags);
    }

    public function testProductSaveSendsTheProductAndItsSku(): void
    {
        $batch = $this->planner->plan(self::rows(['cat_p_12', 'cat_c_p_3']), [12 => ' SH-12 '], self::STORES, 25, 100, true);
        self::assertSame(Batch::MODE_TAGS, $batch->mode);
        self::assertEqualsCanonicalizing(['cat_p_12', 'sku:sh-12', 'cat_c_p_3'], $batch->tags);
        self::assertSame([], $batch->immediate);
        self::assertEqualsCanonicalizing(['cat_p_12', 'cat_c_p_3'], $batch->purgeTags);
        self::assertCount(2, $batch->rows);
    }

    public function testConfigTagsBecomeConfigStoreTagsAndStayImmediate(): void
    {
        $rows = array_merge(self::rows(['gql_store_config_2', 'cms_b_Footer'], true), self::rows(['cat_p_1']));
        $batch = $this->planner->plan($rows, [], self::STORES, 25, 100, true);
        self::assertEqualsCanonicalizing(['config:second', 'cms_b_footer', 'cat_p_1'], $batch->tags);
        self::assertEqualsCanonicalizing(['config:second', 'cms_b_footer'], $batch->immediate);

        $all = $this->planner->plan(self::rows(['gql_currency'], true), [], self::STORES, 25, 100, true);
        self::assertEqualsCanonicalizing(['config:default', 'config:second'], $all->tags);
    }

    public function testAFamilyAboveTheThresholdCollapsesToItsBareTagAndIsNeverImmediate(): void
    {
        $products = array_map(static fn (int $i): string => 'cat_p_' . $i, range(1, 30));
        $blocks = array_map(static fn (int $i): string => 'cms_b_' . $i, range(1, 26));
        $skus = array_combine(range(1, 30), array_map(static fn (int $i): string => 'SKU-' . $i, range(1, 30)));
        $rows = array_merge(self::rows($products), self::rows($blocks, true), self::rows(['cat_c_4', 'cms_p_2'], true));
        $batch = $this->planner->plan($rows, $skus, self::STORES, 25, 100, true);

        self::assertEqualsCanonicalizing(['cat_p', 'cms_b', 'cat_c_4', 'cms_p_2'], $batch->tags);
        self::assertSame(['cms_p_2'], $batch->immediate);
        self::assertSame(['cat_p' => 60, 'cms_b' => 26], $batch->collapsed);
        self::assertCount(count($rows), $batch->rows);
    }

    public function testABareTagCollapsesItsFamilyWithoutReplacingAnything(): void
    {
        $batch = $this->planner->plan(self::rows(['cat_c', 'cat_c_1', 'cat_c_p']), [], self::STORES, 25, 100, true);
        self::assertSame(['cat_c'], $batch->tags);
        self::assertSame(['cat_c' => 1], $batch->collapsed);
        self::assertCount(3, $batch->rows);
    }

    public function testARequestCarriesAtMostMaxTagsAndTheRestWaits(): void
    {
        $tags = array_map(static fn (int $i): string => 'nav:s' . $i, range(1, 150));
        $batch = $this->planner->plan(self::rows($tags), [], self::STORES, 25, 100, true);
        self::assertCount(100, $batch->tags);
        self::assertCount(100, $batch->rows);
    }

    public function testARowLargerThanTheCapIsSentAloneRatherThanNever(): void
    {
        $batch = $this->planner->plan(self::rows(['gql_currency'], true), [], self::STORES, 25, 1, true);
        self::assertEqualsCanonicalizing(['config:default', 'config:second'], $batch->tags);
        self::assertCount(1, $batch->rows);

        $batch = $this->planner->plan(self::rows(['cat_p_3', 'cms_p_1']), [3 => 'SKU-3'], self::STORES, 25, 1, true);
        self::assertSame(['cat_p_3', 'sku:sku-3'], $batch->tags);
        self::assertCount(1, $batch->rows);
    }

    public function testFlushAllReplacesEverythingAndWaitsForItsInterval(): void
    {
        $rows = self::rows(['cat_p_1', '*', 'cms_b_1']);
        $batch = $this->planner->plan($rows, [], self::STORES, 25, 100, true);
        self::assertSame(Batch::MODE_ALL, $batch->mode);
        self::assertSame([], $batch->tags);
        self::assertCount(3, $batch->rows);
        self::assertNull($this->planner->plan($rows, [], self::STORES, 25, 100, false));
    }

    public function testADeletedProductKeepsItsIdTagAndUnsendableValuesAreDropped(): void
    {
        $batch = $this->planner->plan(self::rows(['cat_p_9', 'cat_p_8']), [8 => 'A,B'], self::STORES, 25, 100, true);
        self::assertEqualsCanonicalizing(['cat_p_9', 'cat_p_8'], $batch->tags);
    }

    public function testBodyAndContentHash(): void
    {
        $a = $this->planner->plan(self::rows(['cat_p_1', 'cms_b_2'], false, 1_795_000_000_000), [], self::STORES, 25, 100, true);
        $b = $this->planner->plan(self::rows(['cms_b_2', 'cat_p_1'], false, 1_795_000_000_000), [], self::STORES, 25, 100, true);
        self::assertSame($a->contentHash(), $b->contentHash());
        // The same tags saved again since: a new delivery ID, or the storefront would answer it as a replay.
        $c = $this->planner->plan(self::rows(['cat_p_1', 'cms_b_2'], false, 1_795_000_001_000), [], self::STORES, 25, 100, true);
        self::assertNotSame($a->contentHash(), $c->contentHash());

        $body = json_decode($a->body('5f0c9c1e-7c1a-4f0e-9a55-0d6d1d3b8a11', 2, 1_795_000_005), true);
        self::assertSame(1, $body['version']);
        self::assertSame('5f0c9c1e-7c1a-4f0e-9a55-0d6d1d3b8a11', $body['id']);
        self::assertSame('tags', $body['mode']);
        self::assertSame(2, $body['attempt']);
        self::assertSame(gmdate('Y-m-d\\TH:i:s\\Z', 1_795_000_000), $body['oldest_change_at']);
        self::assertSame('{}', json_encode((object) $body['collapsed']));
    }
}
