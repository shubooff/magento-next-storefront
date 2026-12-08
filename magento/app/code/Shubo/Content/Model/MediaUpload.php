<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Framework\App\Filesystem\DirectoryList;
use Magento\Framework\Filesystem;
use Magento\User\Model\User;
use Shubo\Content\Exception\InvalidMediaException;
use Shubo\Content\Exception\NotAllowedException;
use Shubo\Content\Model\Data\UploadedMedia;

/**
 * Images uploaded from the editor (spec 04, section 3.5). Core accepts only JPEG, PNG and GIF for CMS images; this
 * also accepts WebP and checks the file itself: at most 4 MB, an image of an accepted type by its content (never
 * by the name it came with), at most 8000 pixels a side and 40 megapixels, and one that GD can decode, as core's
 * image validator requires. It also accepts the Hero's background video (#227, D-097): an MP4 or WebM by its
 * container's signature, whose frames it does not read, so its width and height are answered as 0. The file is
 * stored unchanged under a name made from its content, so uploading the same file again answers the same path and
 * writes nothing.
 */
class MediaUpload
{
    public const RESOURCE = 'Magento_Cms::media_gallery';
    public const FOLDER = 'wysiwyg/storefront';
    public const MAX_BYTES = 4 * 1024 * 1024;
    public const MAX_SIDE = 8000;
    public const MAX_PIXELS = 40_000_000;

    /** ISO base media brands of an MP4 (`ftyp` major brand); QuickTime (`qt  `) and HEIF images are not MP4. */
    private const MP4_BRANDS = ['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'dash', 'M4V ', 'mmp4'];

    private const TYPES = [
        IMAGETYPE_JPEG => ['jpg', 'image/jpeg'],
        IMAGETYPE_PNG => ['png', 'image/png'],
        IMAGETYPE_GIF => ['gif', 'image/gif'],
        IMAGETYPE_WEBP => ['webp', 'image/webp'],
    ];

    public function __construct(private readonly Permissions $permissions, private readonly Filesystem $filesystem)
    {
    }

    /**
     * @throws NotAllowedException
     * @throws InvalidMediaException
     */
    public function upload(User $user, string $fileName, string $binary): UploadedMedia
    {
        if (!$this->permissions->isAllowedResource($user, self::RESOURCE)) {
            throw new NotAllowedException(__('You are not allowed to upload images.'));
        }
        $uploaded = $this->plan($fileName, $binary);
        $media = $this->filesystem->getDirectoryWrite(DirectoryList::MEDIA);
        if (!$media->isFile($uploaded->getPath())) {
            $media->writeFile($uploaded->getPath(), $binary);
        }
        return $uploaded;
    }

    /**
     * What `upload` would store, with its checks, writing nothing: Convert to visual plans its copies before it saves
     * the draft and writes them only after (spec 04, section 3.6).
     *
     * @throws InvalidMediaException
     */
    public function plan(string $fileName, string $binary): UploadedMedia
    {
        [$extension, $mime, $width, $height] = $this->inspect($binary);
        $hash = hash('sha256', $binary);
        $path = sprintf('%s/%s/%s-%s.%s', self::FOLDER, substr($hash, 0, 2), self::slug($fileName), substr($hash, 0, 16), $extension);
        return new UploadedMedia($path, $width, $height, $mime, strlen($binary));
    }

    /**
     * @return array{string, string, int, int} extension, MIME type, width, height
     * @throws InvalidMediaException
     */
    public function inspect(string $binary): array
    {
        $size = strlen($binary);
        if ($size === 0) {
            throw new InvalidMediaException(__('The file is empty.'));
        }
        if ($size > self::MAX_BYTES) {
            throw new InvalidMediaException(__('The file is larger than 4 MB.'));
        }
        $video = self::videoType($binary);
        if ($video !== null) {
            return [...$video, 0, 0];
        }
        $info = @getimagesizefromstring($binary);
        if ($info === false || !isset(self::TYPES[$info[2]])) {
            throw new InvalidMediaException(
                __('Only JPEG, PNG, GIF and WebP images, or MP4 and WebM videos, can be uploaded.')
            );
        }
        [$width, $height, $type] = $info;
        if ($width < 1 || $height < 1 || $width > self::MAX_SIDE || $height > self::MAX_SIDE
            || $width * $height > self::MAX_PIXELS) {
            throw new InvalidMediaException(__(
                'The image is %1 × %2 pixels; at most %3 pixels a side and 40 megapixels are accepted.',
                $width,
                $height,
                self::MAX_SIDE
            ));
        }
        if (@imagecreatefromstring($binary) === false) {
            throw new InvalidMediaException(__('The image could not be read.'));
        }
        [$extension, $mime] = self::TYPES[$type];
        return [$extension, $mime, $width, $height];
    }

    /**
     * The extension and MIME type of an MP4 (an `ftyp` box first, with an MP4 brand) or a WebM (an EBML header whose
     * DocType is `webm`), or null for anything else.
     *
     * @return array{string, string}|null
     */
    public static function videoType(string $binary): ?array
    {
        if (strlen($binary) >= 12 && substr($binary, 4, 4) === 'ftyp'
            && in_array(substr($binary, 8, 4), self::MP4_BRANDS, true)) {
            return ['mp4', 'video/mp4'];
        }
        if (str_starts_with($binary, "\x1A\x45\xDF\xA3") && preg_match('/\x42\x82.webm/s', substr($binary, 0, 64)) === 1) {
            return ['webm', 'video/webm'];
        }
        return null;
    }

    /** The readable part of the stored name: the upload's name without its extension, in lower-case ASCII. */
    public static function slug(string $fileName): string
    {
        $base = pathinfo(basename(str_replace('\\', '/', $fileName)), PATHINFO_FILENAME);
        $slug = trim((string) preg_replace('/[^a-z0-9]+/', '-', strtolower($base)), '-');
        $slug = rtrim(substr($slug, 0, 40), '-');
        return $slug === '' ? 'image' : $slug;
    }
}
