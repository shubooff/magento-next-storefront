<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration;

use Magento\Framework\App\Filesystem\DirectoryList;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Filesystem;
use Magento\Framework\ObjectManagerInterface;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Exception\NotAllowedException;
use Shubo\Content\Model\ContentStatus;
use Shubo\Content\Model\ConvertToVisual;
use Shubo\Content\Model\DocumentService;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Model\MediaUpload;
use Shubo\Content\Test\Integration\Support\ContentFixtures;

/**
 * Convert to visual on stored HTML from Magento's WYSIWYG editor and from Page Builder (spec 04, section 3.6, check
 * 18): an unpublished draft of RichText, Image and SpecTable blocks in order, images copied into the upload folder,
 * the report, the refusals and the permissions.
 *
 * The two converted trees are kept in `_files/converted-trees.json`, which the storefront's
 * `tests/unit/cms-converted-tree.test.ts` parses with the blocks' schemas and loads into Puck's rich-text field. Run
 * with `SHUBO_UPDATE_CONVERTED_TREES=1` to write it again after a deliberate change.
 *
 * @magentoAppArea adminhtml
 * @magentoDbIsolation enabled
 */
class ConvertToVisualTest extends TestCase
{
    private const FILES = __DIR__ . '/_files/';
    private const TREES = self::FILES . 'converted-trees.json';

    private ObjectManagerInterface $om;
    private ContentFixtures $fixtures;
    private ConvertToVisual $convert;

    protected function setUp(): void
    {
        $this->om = Bootstrap::getObjectManager();
        $this->fixtures = new ContentFixtures();
        $this->convert = $this->om->create(ConvertToVisual::class);
        $this->convert->setIdGenerator(self::ids());
        $media = $this->om->get(Filesystem::class)->getDirectoryWrite(DirectoryList::MEDIA);
        $media->writeFile('wysiwyg/shirts/shirt.png', (string) file_get_contents(self::FILES . 'shirt.png'));
        $media->writeFile('wysiwyg/shirts/drawing.svg', (string) file_get_contents(self::FILES . 'drawing.svg'));
        $media->writeFile('wysiwyg/story/linen.jpg', (string) file_get_contents(self::FILES . 'linen.jpg'));
    }

    public function testAWysiwygAndAPageBuilderPageBecomeDraftsOfBlocks(): void
    {
        $admin = $this->editor();
        $trees = [];
        foreach (['wysiwyg' => 'wysiwyg-page.html', 'pagebuilder' => 'pagebuilder-page.html'] as $name => $file) {
            $html = (string) file_get_contents(self::FILES . $file);
            $page = $this->fixtures->page(['content' => $html]);
            $id = (int) $page->getId();
            $this->convert->setIdGenerator(self::ids());

            $result = $this->convert->convert(EntityType::Page, $id, $admin);

            $row = $this->documentRow(EntityType::Page, $id);
            $this->assertNull($row['published_json'], 'Nothing is published.');
            $this->assertSame(ConvertToVisual::SCHEMA_VERSION, (int) $row['schema_version']);
            $this->assertSame(
                ContentStatus::NEVER_PUBLISHED,
                $this->om->get(ContentStatus::class)->forEntity(EntityType::Page, $id, $html)
            );
            $this->assertSame($html, $this->om->create(\Magento\Cms\Model\Page::class)->load($id)->getContent(), 'content is left as it was.');
            // Decoded as objects, so `root.props` stays `{}` in the file.
            $trees[$name] = ['tree' => json_decode((string) $row['draft_json'], false, 512, JSON_THROW_ON_ERROR), 'report' => $result->notCarriedOver];
            $this->assertSame(count($trees[$name]['tree']->content), $result->blocks);
            $this->assertSame($page->getTitle(), $result->title);
        }

        $this->assertSame(
            ['RichText', 'Image', 'RichText', 'SpecTable'],
            array_column($trees['wysiwyg']['tree']->content, 'type')
        );
        $this->assertSame(
            ['The {{widget}} directive (Magento\CatalogWidget\Block\Product\ProductsList)', 'Image drawing.svg: Only JPEG, PNG, GIF and WebP images, or MP4 and WebM videos, can be uploaded'],
            $trees['wysiwyg']['report']
        );
        $this->assertSame(['RichText', 'Image', 'SpecTable', 'RichText'], array_column($trees['pagebuilder']['tree']->content, 'type'));
        $this->assertSame(
            ['The {{widget}} directive (Magento\CatalogWidget\Block\Product\ProductsList)', 'The column layout', 'A Page Builder product list'],
            $trees['pagebuilder']['report']
        );
        $image = json_decode((string) json_encode($trees['pagebuilder']['tree']->content[1]->props), true);
        $this->assertMatchesRegularExpression('#^wysiwyg/storefront/[0-9a-f]{2}/linen-[0-9a-f]{16}\.jpg$#', $image['image']['path']);
        $this->assertSame([64, 40, 'Linen on the table'], [$image['image']['width'], $image['image']['height'], $image['image']['alt']]);
        $this->assertSame('Washed linen, before cutting', $image['caption']);
        $this->assertTrue(
            $this->om->get(Filesystem::class)->getDirectoryRead(DirectoryList::MEDIA)->isFile($image['image']['path']),
            'The image is copied into the upload folder.'
        );

        $json = json_encode($trees, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR) . "\n";
        if (getenv('SHUBO_UPDATE_CONVERTED_TREES') === '1') {
            file_put_contents(self::TREES, $json);
        }
        $this->assertSame((string) file_get_contents(self::TREES), $json, 'The storefront test reads _files/converted-trees.json.');
    }

    public function testThePublishedDraftIsLiveAndConvertingAgainIsRefused(): void
    {
        $admin = $this->editor();
        $id = (int) $this->fixtures->page(['content' => '<p>Hello</p>'])->getId();
        $this->convert->convert(EntityType::Page, $id, $admin);
        $document = $this->om->get(DocumentService::class);
        $document->publish(EntityType::Page, $id, $document->get(EntityType::Page, $id, $admin)->getLockVersion(), $admin);
        $this->assertSame(ContentStatus::PUBLISHED, $this->om->get(ContentStatus::class)->forEntity(EntityType::Page, $id, '<p>Hello</p>'));

        $this->expectException(LocalizedException::class);
        $this->expectExceptionMessage('It already has visual content.');
        $this->convert->convert(EntityType::Page, $id, $admin);
    }

    public function testABlockConvertsToo(): void
    {
        $id = (int) $this->fixtures->block()->getId();
        $result = $this->convert->convert(EntityType::Block, $id, $this->editor());
        $this->assertSame(1, $result->blocks);
        $this->assertNotNull($this->documentRow(EntityType::Block, $id)['draft_json']);
    }

    public function testAnEntityWithoutHtmlIsRefused(): void
    {
        $id = (int) $this->fixtures->page(['content' => " \n "])->getId();
        $this->expectException(LocalizedException::class);
        $this->expectExceptionMessage('It has no HTML to convert.');
        $this->convert->convert(EntityType::Page, $id, $this->editor());
    }

    public function testItNeedsTheEditPermission(): void
    {
        $id = (int) $this->fixtures->page()->getId();
        $this->expectException(NotAllowedException::class);
        $this->convert->convert(EntityType::Page, $id, $this->fixtures->admin(['Shubo_Content::block_edit', MediaUpload::RESOURCE]));
    }

    public function testCopyingAnImageNeedsTheUploadPermissionAndTextAloneDoesNot(): void
    {
        $admin = $this->fixtures->admin(['Shubo_Content::page_edit']);
        $text = (int) $this->fixtures->page(['content' => '<p>Only text</p>'])->getId();
        $this->assertSame(1, $this->convert->convert(EntityType::Page, $text, $admin)->blocks);

        $image = (int) $this->fixtures->page(['content' => '<p><img src="{{media url="wysiwyg/story/linen.jpg"}}"></p>'])->getId();
        try {
            $this->convert->convert(EntityType::Page, $image, $admin);
            $this->fail('An image to copy needs Magento_Cms::media_gallery.');
        } catch (NotAllowedException) {
            $this->assertNull($this->documentRow(EntityType::Page, $image), 'A refused convert writes nothing.');
        }
    }

    public function testAMissingImageIsListed(): void
    {
        $id = (int) $this->fixtures->page(['content' => '<p>Text</p><img src="{{media url="wysiwyg/gone.jpg"}}">'])->getId();
        $result = $this->convert->convert(EntityType::Page, $id, $this->editor());
        $this->assertSame(1, $result->blocks);
        $this->assertSame(['Image gone.jpg: the file is missing'], $result->notCarriedOver);
    }

    public function testAVideoIsNotStoredAndARefusedSaveLeavesNoFile(): void
    {
        $media = $this->om->get(Filesystem::class)->getDirectoryWrite(DirectoryList::MEDIA);
        // An MP4's `ftyp` box: the upload service would take it as the Hero's video.
        $media->writeFile('wysiwyg/clips/clip.mp4', pack('N', 24) . 'ftypisom' . pack('N', 512) . 'isommp41');
        $id = (int) $this->fixtures->page(['content' => '<p>Text</p><img src="{{media url="wysiwyg/clips/clip.mp4"}}">'])->getId();
        $result = $this->convert->convert(EntityType::Page, $id, $this->editor());
        $this->assertSame(['Image clip.mp4: not an image'], $result->notCarriedOver);
        $this->assertSame([], $this->storedNamed('clip-'), 'The video is not written to the upload folder.');

        // A save refused after the images are planned (a concurrent Convert) writes none of them.
        $documents = $this->createStub(DocumentService::class);
        $documents->method('saveDraft')->willThrowException(new \Shubo\Content\Exception\StaleLockException(3));
        $convert = $this->om->create(ConvertToVisual::class, ['documentService' => $documents]);
        $media->writeFile('wysiwyg/refused/refused.jpg', (string) file_get_contents(self::FILES . 'linen.jpg') . ' ');
        $page = (int) $this->fixtures->page(['content' => '<img src="{{media url="wysiwyg/refused/refused.jpg"}}">'])->getId();
        try {
            $convert->convert(EntityType::Page, $page, $this->editor());
            $this->fail('The refused save is reported.');
        } catch (LocalizedException $e) {
            $this->assertSame('It already has visual content.', $e->getMessage());
        }
        $this->assertSame([], $this->storedNamed('refused-'), 'No image is left behind.');
    }

    /** @return string[] files in the upload folder whose name starts so */
    private function storedNamed(string $prefix): array
    {
        $root = $this->om->get(Filesystem::class)->getDirectoryRead(DirectoryList::MEDIA)->getAbsolutePath(MediaUpload::FOLDER);
        return array_values(array_filter(
            glob($root . '/*/*') ?: [],
            static fn (string $file): bool => str_starts_with(basename($file), $prefix)
        ));
    }

    private function editor(): \Magento\User\Model\User
    {
        return $this->fixtures->admin([...ContentFixtures::ALL, MediaUpload::RESOURCE]);
    }

    /** @return array<string, mixed>|null */
    private function documentRow(EntityType $type, int $id): ?array
    {
        $resource = $this->om->get(\Magento\Framework\App\ResourceConnection::class);
        $db = $resource->getConnection();
        $row = $db->fetchRow($db->select()->from($resource->getTableName(DocumentService::DOCUMENTS))
            ->where('entity_type = ?', $type->value)->where('entity_id = ?', $id));
        return $row ?: null;
    }

    /** Block IDs `<Type>-1`, `<Type>-2`, … per type, so the trees compare. */
    private static function ids(): \Closure
    {
        $count = [];
        return static function (string $type) use (&$count): string {
            $count[$type] = ($count[$type] ?? 0) + 1;
            return $type . '-' . $count[$type];
        };
    }
}
