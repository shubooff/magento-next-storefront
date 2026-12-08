<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Unit\Model;

use Magento\Framework\Exception\NoSuchEntityException;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Model\Action;
use Shubo\Content\Model\EntityType;

class EntityTypeTest extends TestCase
{
    public function testUrlNames(): void
    {
        $this->assertSame(EntityType::Page, EntityType::fromUrl('cms-page'));
        $this->assertSame(EntityType::Block, EntityType::fromUrl('cms-block'));
        $this->assertSame('cms-page', EntityType::Page->urlName());
        $this->assertSame('cms-block', EntityType::Block->urlName());
    }

    public function testUnknownTypesAreNotFound(): void
    {
        foreach (['cms_page', 'page', 'product', ''] as $type) {
            try {
                EntityType::fromUrl($type);
                $this->fail("'$type' was accepted");
            } catch (NoSuchEntityException) {
                $this->addToAssertionCount(1);
            }
        }
    }

    public function testResourcesMatchTheAcl(): void
    {
        $acl = (string) file_get_contents(__DIR__ . '/../../../etc/acl.xml');
        foreach (EntityType::cases() as $type) {
            foreach (Action::cases() as $action) {
                $resource = $type->resource($action);
                $this->assertStringContainsString('id="' . $resource . '"', $acl, $resource);
            }
        }
        $this->assertSame('Shubo_Content::block_restore', EntityType::Block->resource(Action::Restore));
    }
}
