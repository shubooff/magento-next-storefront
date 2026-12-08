<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\App\Filesystem\DirectoryList;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\Filesystem;
use Magento\Framework\UrlInterface;
use Magento\Store\Model\ScopeInterface;
use Magento\Store\Model\StoreManagerInterface;
use Magento\User\Model\User;
use Shubo\Content\Exception\InvalidMediaException;
use Shubo\Content\Exception\NotAllowedException;
use Shubo\Content\Exception\StaleLockException;
use Shubo\Content\Model\Admin\EntryLink;
use Shubo\Content\Model\Convert\Conversion;
use Shubo\Content\Model\Convert\HtmlConverter;
use Shubo\Content\Model\Convert\Report;

/**
 * "Convert to visual" (spec 04, section 3.6; D-114): an *HTML* page's or block's stored HTML becomes an unpublished
 * draft of blocks, and the answer lists what could not be carried over. Manual only. Needs `…_edit`, and
 * `Magento_Cms::media_gallery` when the HTML has an image to copy (each image is copied into the upload folder
 * through the upload service, with its checks). Refused for an entity that already has a document or has no HTML.
 * `content` is left as it was; nothing is published.
 */
class ConvertToVisual
{
    /** The storefront's `SCHEMA_VERSION` (`storefront/blocks/migrations.ts`), which the converted tree is written in. */
    public const SCHEMA_VERSION = 1;

    /** @var (\Closure(string): string)|null */
    private ?\Closure $newId = null;

    public function __construct(
        private readonly Permissions $permissions,
        private readonly CmsEntities $entities,
        private readonly DocumentPresence $documents,
        private readonly DocumentService $documentService,
        private readonly MediaUpload $mediaUpload,
        private readonly Filesystem $filesystem,
        private readonly StoreManagerInterface $storeManager,
        private readonly ScopeConfigInterface $config
    ) {
    }

    /** For tests: block IDs from a function instead of random ones. */
    public function setIdGenerator(?\Closure $newId): void
    {
        $this->newId = $newId;
    }

    /**
     * @throws NotAllowedException without `…_edit`, or without the media permission when an image must be copied
     * @throws NoSuchEntityException
     * @throws LocalizedException when the entity has a document already or no HTML
     */
    public function convert(EntityType $type, int $id, User $user): ConvertResult
    {
        $this->permissions->assertAllowed($user, $type, Action::Edit);
        $model = $this->entities->load($type, $id);
        if ($this->documents->exists($type, $id)) {
            throw new LocalizedException(__('It already has visual content.'));
        }
        $content = (string) $model->getData('content');
        if (!ContentStatus::hasHtml($content)) {
            throw new LocalizedException(__('It has no HTML to convert.'));
        }
        $conversion = $this->converter()->convert($content);
        [$blocks, $copies] = $this->planImages($conversion, $user);
        $tree = json_encode(
            ['root' => ['props' => new \stdClass()], 'content' => $blocks],
            JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR
        );
        try {
            $this->documentService->saveDraft($type, $id, $tree, self::SCHEMA_VERSION, 0, $user);
        } catch (StaleLockException) {
            throw new LocalizedException(__('It already has visual content.'));
        }
        // Only a saved draft gets its images: a refused save leaves no file behind.
        foreach ($copies as [$name, $binary]) {
            $this->mediaUpload->upload($user, $name, $binary);
        }
        return new ConvertResult((string) $model->getData('title'), count($blocks), $conversion->report->items());
    }

    private function converter(): HtmlConverter
    {
        $mediaBases = [];
        $siteHosts = [];
        foreach ($this->storeManager->getStores(true) as $store) {
            foreach ([true, false] as $secure) {
                $mediaBases[] = rtrim((string) $store->getBaseUrl(UrlInterface::URL_TYPE_MEDIA, $secure), '/') . '/';
                foreach (['web/secure/base_link_url', 'web/unsecure/base_link_url'] as $path) {
                    $url = (string) $this->config->getValue($path, ScopeInterface::SCOPE_STORE, $store->getId());
                    if (preg_match('#^https?://([^/?\#]+)#i', $url, $match) === 1) {
                        $siteHosts[] = strtolower($match[1]);
                    }
                }
            }
        }
        $default = $this->storeManager->getDefaultStoreView() ?? $this->storeManager->getStore();
        $mediaBase = rtrim((string) $default->getBaseUrl(UrlInterface::URL_TYPE_MEDIA, true), '/') . '/';
        return new HtmlConverter(
            $mediaBase,
            array_values(array_unique($mediaBases)),
            array_values(array_unique($siteHosts)),
            $this->newId ?? static fn (string $type): string => $type . '-' . self::uuid()
        );
    }

    /**
     * Plans each Image block's copy into the upload folder with the upload service's checks, writing nothing; an
     * image it refuses (a video included), or whose file is missing, is left out and listed.
     *
     * @return array{0: array<int, array<string, mixed>>, 1: array<int, array{0: string, 1: string}>} the blocks as
     *     stored, and the files to write (name, content)
     */
    private function planImages(Conversion $conversion, User $user): array
    {
        $images = array_filter($conversion->blocks, static fn (array $block): bool => $block['type'] === 'Image');
        if ($images !== [] && !$this->permissions->isAllowedResource($user, MediaUpload::RESOURCE)) {
            throw new NotAllowedException(__('Its images must be copied, and you are not allowed to upload images.'));
        }
        $media = $this->filesystem->getDirectoryRead(DirectoryList::MEDIA);
        $blocks = [];
        $copies = [];
        foreach ($conversion->blocks as $block) {
            if ($block['type'] === 'Image') {
                $copy = $this->plan($media, (string) $block['source'], $conversion->report);
                if ($copy === null) {
                    continue;
                }
                [$planned, $name, $binary] = $copy;
                $copies[] = [$name, $binary];
                $block['props']['image'] = [
                    'path' => $planned->getPath(),
                    'width' => $planned->getWidth(),
                    'height' => $planned->getHeight(),
                    'alt' => $block['props']['image']['alt'],
                ];
            }
            $blocks[] = ['type' => $block['type'], 'props' => $block['props']];
        }
        return [$blocks, $copies];
    }

    /** @return array{0: \Shubo\Content\Model\Data\UploadedMedia, 1: string, 2: string}|null the plan, name and content */
    private function plan(
        \Magento\Framework\Filesystem\Directory\ReadInterface $media,
        string $source,
        Report $report
    ): ?array {
        $name = basename($source);
        try {
            if (!$media->isFile($source)) {
                $report->add(sprintf('Image %s: the file is missing', $name));
                return null;
            }
            $binary = $media->readFile($source);
            $planned = $this->mediaUpload->plan(pathinfo($name, PATHINFO_FILENAME), $binary);
        } catch (InvalidMediaException $e) {
            $report->add(sprintf('Image %s: %s', $name, rtrim($e->getMessage(), '.')));
            return null;
        } catch (\Magento\Framework\Exception\FileSystemException|\Magento\Framework\Exception\ValidatorException) {
            $report->add(sprintf('Image %s: the file could not be read', $name));
            return null;
        }
        if (!str_starts_with($planned->getMime(), 'image/')) {
            $report->add(sprintf('Image %s: not an image', $name));
            return null;
        }
        return [$planned, pathinfo($name, PATHINFO_FILENAME), $binary];
    }

    private static function uuid(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }
}
