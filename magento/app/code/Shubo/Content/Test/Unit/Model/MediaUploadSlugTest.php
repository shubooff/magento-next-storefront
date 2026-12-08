<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Unit\Model;

use PHPUnit\Framework\TestCase;
use Shubo\Content\Model\MediaUpload;

class MediaUploadSlugTest extends TestCase
{
    public function testTheStoredNameIsReadableLowerCaseAscii(): void
    {
        $this->assertSame('summer-sale-2026', MediaUpload::slug('Summer Sale 2026.PNG'));
        $this->assertSame('hero', MediaUpload::slug('../../etc/hero.jpg'));
        $this->assertSame('hero', MediaUpload::slug('C:\\photos\\hero.webp'));
        $this->assertSame('a-b', MediaUpload::slug('--a__b--.gif'));
        $this->assertSame(str_repeat('x', 40), MediaUpload::slug(str_repeat('x', 60) . '.png'));
    }

    public function testANameWithNothingReadableBecomesImage(): void
    {
        $this->assertSame('image', MediaUpload::slug(''));
        $this->assertSame('image', MediaUpload::slug('.png'));
        $this->assertSame('image', MediaUpload::slug('ფოტო.jpg'));
    }
}
