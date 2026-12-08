<?php
declare(strict_types=1);

namespace Shubo\ContentGraphQl\Test\Unit\Model;

use PHPUnit\Framework\TestCase;
use Shubo\Content\Model\Data\PublishedTree;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Model\PublishedTrees;
use Shubo\ContentGraphQl\Model\PublishedTreeBatch;

class PublishedTreeBatchTest extends TestCase
{
    /** @var list<array{0: EntityType, 1: list<int>}> */
    private array $reads = [];
    private PublishedTreeBatch $batch;

    protected function setUp(): void
    {
        $trees = $this->createStub(PublishedTrees::class);
        $trees->method('forEntities')->willReturnCallback(function (EntityType $type, array $ids): array {
            $this->reads[] = [$type, array_values($ids)];
            $found = [];
            foreach ($ids as $id) {
                if ($id % 2 === 1) {
                    $found[$id] = new PublishedTree("{$type->value}-{$id}", 1, count($this->reads), '2026-11-22T00:00:00Z');
                }
            }
            return $found;
        });
        $this->batch = new PublishedTreeBatch($trees);
    }

    public function testEverythingAddedIsReadInOneQueryPerType(): void
    {
        $this->batch->add(EntityType::Block, 1);
        $this->batch->add(EntityType::Block, 2);
        $this->batch->add(EntityType::Page, 3);
        $this->batch->add(EntityType::Block, 1);

        $this->assertSame('cms_block-1', $this->batch->get(EntityType::Block, 1)?->json);
        $this->assertNull($this->batch->get(EntityType::Block, 2));
        $this->assertSame('cms_page-3', $this->batch->get(EntityType::Page, 3)?->json);
        $this->assertSame('cms_block-1', $this->batch->get(EntityType::Block, 1)?->json);

        $this->assertEquals([[EntityType::Block, [1, 2]], [EntityType::Page, [3]]], $this->reads);
    }

    public function testAnEntityNotAddedIsReadWhenAsked(): void
    {
        $this->assertSame('cms_page-5', $this->batch->get(EntityType::Page, 5)?->json);
        $this->assertEquals([[EntityType::Page, [5]]], $this->reads);
    }

    public function testANewRoundOfAddingReadsAgainSoALaterRequestSeesANewPublish(): void
    {
        $this->batch->add(EntityType::Page, 1);
        $this->assertSame(1, $this->batch->get(EntityType::Page, 1)?->revision);

        $this->batch->add(EntityType::Page, 1);
        $this->assertSame(2, $this->batch->get(EntityType::Page, 1)?->revision);
    }

    public function testResetForgetsWhatWasRead(): void
    {
        $this->batch->get(EntityType::Page, 1);
        $this->batch->_resetState();
        $this->batch->get(EntityType::Page, 1);
        $this->assertCount(2, $this->reads);
    }
}
