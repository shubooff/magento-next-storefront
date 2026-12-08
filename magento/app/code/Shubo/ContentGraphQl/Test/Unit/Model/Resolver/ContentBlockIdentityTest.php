<?php
declare(strict_types=1);

namespace Shubo\ContentGraphQl\Test\Unit\Model\Resolver;

use PHPUnit\Framework\TestCase;
use Shubo\ContentGraphQl\Model\Resolver\ContentBlockIdentity;

class ContentBlockIdentityTest extends TestCase
{
    public function testABlockGivesTheTagsCoreGivesACmsBlocksAnswer(): void
    {
        $this->assertSame(
            ['cms_b', 'cms_b_7', 'cms_b_product-story'],
            (new ContentBlockIdentity())->getIdentities(['block_id' => 7, 'identifier' => 'product-story'])
        );
    }

    public function testNoBlockGivesNoTags(): void
    {
        $this->assertSame([], (new ContentBlockIdentity())->getIdentities([]));
        $this->assertSame([], (new ContentBlockIdentity())->getIdentities(['content_block' => null]));
    }
}
