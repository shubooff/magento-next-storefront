<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\Framework\App\Filesystem\DirectoryList;
use Magento\Framework\Filesystem;
use Magento\Framework\Webapi\Exception as WebapiException;
use Magento\Framework\Webapi\Rest\Request;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Exception\InvalidMediaException;
use Shubo\Content\Exception\NotAllowedException;
use Shubo\Content\Model\Auth\EditorSessions;
use Shubo\Content\Model\MediaUpload;
use Shubo\Content\Model\Rest\EditorMedia;
use Shubo\Content\Test\Integration\Support\ContentFixtures;

/**
 * The editor's image upload (spec 04, sections 3.3 to 3.5): the service with admins whose roles allow exactly the
 * resources named, and the REST class with a signed request.
 *
 * @magentoDbIsolation enabled
 */
class MediaUploadTest extends TestCase
{
    private const GALLERY = ['Magento_Cms::media_gallery'];

    private ContentFixtures $fixtures;
    /** @var string[] */
    private array $written = [];

    protected function setUp(): void
    {
        $this->fixtures = new ContentFixtures();
    }

    protected function tearDown(): void
    {
        $media = Bootstrap::getObjectManager()->get(Filesystem::class)->getDirectoryWrite(DirectoryList::MEDIA);
        foreach ($this->written as $path) {
            if ($media->isFile($path)) {
                $media->delete($path);
            }
        }
    }

    public function testAnImageIsStoredUnderItsContentAndAnsweredWithItsSize(): void
    {
        $png = self::image('png', 30, 20);
        $first = $this->upload($this->fixtures->admin(self::GALLERY), 'Summer Hero.PNG', $png);

        $hash = hash('sha256', $png);
        $this->assertSame(
            sprintf('wysiwyg/storefront/%s/summer-hero-%s.png', substr($hash, 0, 2), substr($hash, 0, 16)),
            $first->getPath()
        );
        $this->assertSame([30, 20, 'image/png', strlen($png)], [
            $first->getWidth(), $first->getHeight(), $first->getMime(), $first->getSize(),
        ]);
        $media = Bootstrap::getObjectManager()->get(Filesystem::class)->getDirectoryRead(DirectoryList::MEDIA);
        $this->assertSame($png, $media->readFile($first->getPath()));

        $again = $this->upload($this->fixtures->admin(self::GALLERY), 'Summer Hero.PNG', $png);
        $this->assertSame($first->getPath(), $again->getPath(), 'The same image under the same name is one file.');
    }

    public function testEveryAcceptedTypeIsNamedByItsContentNotItsName(): void
    {
        $admin = $this->fixtures->admin(self::GALLERY);
        foreach (['jpg' => 'image/jpeg', 'gif' => 'image/gif', 'webp' => 'image/webp'] as $type => $mime) {
            $uploaded = $this->upload($admin, 'photo.png', self::image($type, 12, 8));
            $this->assertStringEndsWith(".$type", $uploaded->getPath());
            $this->assertSame($mime, $uploaded->getMime());
            $this->assertSame([12, 8], [$uploaded->getWidth(), $uploaded->getHeight()]);
        }
    }

    public function testAnMp4OrWebmVideoIsStoredByItsSignatureWithNoSize(): void
    {
        $admin = $this->fixtures->admin(self::GALLERY);
        foreach (['mp4' => [self::mp4(), 'video/mp4'], 'webm' => [self::webm(), 'video/webm']] as $type => [$binary, $mime]) {
            $uploaded = $this->upload($admin, 'Hero Loop.mov', $binary);
            $hash = hash('sha256', $binary);
            $this->assertSame(
                sprintf('wysiwyg/storefront/%s/hero-loop-%s.%s', substr($hash, 0, 2), substr($hash, 0, 16), $type),
                $uploaded->getPath()
            );
            $this->assertSame([0, 0, $mime, strlen($binary)], [
                $uploaded->getWidth(), $uploaded->getHeight(), $uploaded->getMime(), $uploaded->getSize(),
            ]);
        }
    }

    public function testFilesThatAreNotAcceptedImagesAreRefusedWithTheReason(): void
    {
        $admin = $this->fixtures->admin(self::GALLERY);
        $png = self::image('png', 4, 4);
        $cases = [
            'empty' => ['', 'empty'],
            'text' => ['<html><script>alert(1)</script></html>', 'Only JPEG, PNG, GIF and WebP'],
            'svg' => ['<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>', 'Only JPEG, PNG, GIF and WebP'],
            'bmp' => [self::bmp(), 'Only JPEG, PNG, GIF and WebP'],
            'QuickTime' => [substr_replace(self::mp4(), 'qt  ', 8, 4), 'or MP4 and WebM videos'],
            'Matroska' => [str_replace('webm', 'mkv!', self::webm()), 'or MP4 and WebM videos'],
            'video over 4 MB' => [self::mp4() . str_repeat("\0", MediaUpload::MAX_BYTES), 'larger than 4 MB'],
            'over 4 MB' => [$png . str_repeat("\0", MediaUpload::MAX_BYTES), 'larger than 4 MB'],
            'too wide' => [self::image('png', MediaUpload::MAX_SIDE + 1, 1), '8001 × 1 pixels'],
            'too many pixels' => [self::image('png', 7000, 6000), '7000 × 6000 pixels'],
            'cut off' => [substr($png, 0, 40), 'could not be read'],
        ];
        $service = Bootstrap::getObjectManager()->get(MediaUpload::class);
        foreach ($cases as $name => [$binary, $reason]) {
            try {
                $service->upload($admin, 'x.png', $binary);
                $this->fail("The $name file was stored.");
            } catch (InvalidMediaException $e) {
                $this->assertStringContainsString($reason, $e->getMessage(), $name);
            }
        }
    }

    public function testUploadingNeedsTheMediaGalleryPermission(): void
    {
        $service = Bootstrap::getObjectManager()->get(MediaUpload::class);
        foreach ([ContentFixtures::ALL, ['Magento_Cms::page'], []] as $resources) {
            try {
                $service->upload($this->fixtures->admin($resources), 'x.png', self::image('png', 2, 2));
                $this->fail('An admin without the media gallery uploaded.');
            } catch (NotAllowedException) {
                $this->addToAssertionCount(1);
            }
        }
        try {
            $service->upload($this->fixtures->admin(self::GALLERY, false), 'x.png', self::image('png', 2, 2));
            $this->fail('An inactive admin uploaded.');
        } catch (NotAllowedException) {
            $this->addToAssertionCount(1);
        }
    }

    public function testTheRestRouteAnswers400ForABadFileAnd403WithoutThePermission(): void
    {
        $png = self::image('png', 5, 5);
        $uploaded = $this->rest($this->fixtures->admin(self::GALLERY), 'e2e.png', base64_encode($png));
        $this->written[] = $uploaded->getPath();
        $this->assertSame(5, $uploaded->getWidth());

        foreach (['not base64!' => 'not valid base64', base64_encode('hello') => 'Only JPEG'] as $content => $reason) {
            try {
                $this->rest($this->fixtures->admin(self::GALLERY), 'x.png', $content);
                $this->fail('A bad file was stored.');
            } catch (WebapiException $e) {
                $this->assertSame(400, $e->getHttpCode());
                $this->assertStringContainsString($reason, $e->getMessage());
                $this->assertSame(['reason' => 'image'], $e->getDetails());
            }
        }
        try {
            $this->rest($this->fixtures->admin(ContentFixtures::ALL), 'x.png', base64_encode($png));
            $this->fail('An admin without the media gallery uploaded.');
        } catch (WebapiException $e) {
            $this->assertSame(403, $e->getHttpCode());
        }
    }

    private function upload(\Magento\User\Model\User $admin, string $name, string $binary): \Shubo\Content\Api\Data\UploadedMediaInterface
    {
        $uploaded = Bootstrap::getObjectManager()->get(MediaUpload::class)->upload($admin, $name, $binary);
        $this->written[] = $uploaded->getPath();
        return $uploaded;
    }

    private function rest(\Magento\User\Model\User $admin, string $name, string $content): \Shubo\Content\Api\Data\UploadedMediaInterface
    {
        $token = Bootstrap::getObjectManager()->get(EditorSessions::class)->create((int) $admin->getId(), 1);
        $path = '/rest/V1/shubo-content/media';
        $body = json_encode(['file_name' => $name, 'content' => $content], JSON_THROW_ON_ERROR);
        $signed = AuthenticatorTest::signed($token, 'POST', $path, $body);
        $request = Bootstrap::getObjectManager()->create(Request::class);
        $request->setMethod('POST');
        $request->setRequestUri($path);
        $request->setContent($body);
        $request->getHeaders()->addHeaders([
            'X-Shubo-Timestamp' => $signed->timestamp,
            'X-Shubo-Signature' => $signed->signature,
            'X-Shubo-Editor-Session' => $token,
        ]);
        return Bootstrap::getObjectManager()->create(EditorMedia::class, [
            'request' => $request,
            'authenticator' => AuthenticatorTest::authenticator(AuthenticatorTest::SECRET),
        ])->upload($name, $content);
    }

    private static function image(string $type, int $width, int $height): string
    {
        $image = imagecreatetruecolor($width, $height);
        imagefill($image, 0, 0, (int) imagecolorallocate($image, 200, 80, 40));
        ob_start();
        match ($type) {
            'png' => imagepng($image),
            'jpg' => imagejpeg($image),
            'gif' => imagegif($image),
            'webp' => imagewebp($image),
        };
        return (string) ob_get_clean();
    }

    private static function bmp(): string
    {
        $image = imagecreatetruecolor(2, 2);
        ob_start();
        imagebmp($image);
        return (string) ob_get_clean();
    }

    /** The start of an MP4: an `ftyp` box with the `isom` brand, then an empty `mdat`. */
    private static function mp4(): string
    {
        return pack('N', 24) . 'ftypisom' . pack('N', 512) . 'isomiso2' . pack('N', 8) . 'mdat';
    }

    /** The start of a WebM: an EBML header whose DocType is `webm`, then a Segment. */
    private static function webm(): string
    {
        return "\x1A\x45\xDF\xA3\x9F\x42\x86\x81\x01\x42\xF7\x81\x01\x42\xF2\x81\x04\x42\xF3\x81\x08"
            . "\x42\x82\x84webm\x42\x87\x81\x04\x42\x85\x81\x02\x18\x53\x80\x67\x01\xFF\xFF\xFF\xFF\xFF\xFF\xFF";
    }
}
