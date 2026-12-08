<?php
declare(strict_types=1);

namespace Shubo\DemoContent\Model;

use Magento\Framework\Exception\LocalizedException;
use Shubo\SampleCatalog\Model\Data\DataSource;
use Shubo\SampleCatalog\Model\Image\Placeholder;
use Shubo\SampleCatalog\Model\Image\SlotSource;
use Shubo\SampleCatalog\Model\Part\CmsPart;

/**
 * The demo catalogue's CMS image slots, as its own install names them (spec 08 section 7.5): the slot's current file,
 * `<slot>-<first 8 hex of its hash>.<ext>` under `wysiwyg/sample-catalog/`, from the catalogue's `SlotSource`, the
 * same code the catalogue uploads with. So a definition names slots, never a file of one catalogue version (#291).
 * It assumes the catalogue was installed from its own `data/media/` (its default; not `--media-dir`). The catalogue
 * is a soft dependency, as for the rest of this module: none of its classes is in a constructor, so Magento compiles
 * without the package, and only a run of the command needs it.
 */
class CatalogueImages
{
    private ?SlotSource $slots = null;

    /** @var array<string, array<string, mixed>>|null */
    private ?array $manifest = null;

    private ?DataSource $data = null;

    /**
     * @return array{file: string, path: string, width: int, height: int, real: bool} the file name, its path under
     *     the media directory, the slot's size, and whether the catalogue ships a real image for it
     * @throws LocalizedException when the catalogue is not installed or has no such slot
     */
    public function slot(string $name): array
    {
        if (!class_exists(DataSource::class)) {
            throw new LocalizedException(__('The demo content needs the demo catalogue (shubo/module-sample-catalog).'));
        }
        $data = $this->data ??= new DataSource();
        $this->manifest ??= $data->slots();
        $slot = $this->manifest[$name] ?? null;
        if ($slot === null) {
            throw new LocalizedException(__('The demo catalogue has no image slot %1.', $name));
        }
        // Resolving never draws, so the placeholder needs no font here.
        $this->slots ??= new SlotSource($data->dir() . '/media', new Placeholder());
        $resolved = $this->slots->resolve($slot);
        return [
            'file' => $resolved['file'],
            'path' => CmsPart::MEDIA_DIR . '/' . $resolved['file'],
            'width' => (int) $slot['width'],
            'height' => (int) $slot['height'],
            'real' => $resolved['source'] === 'real',
        ];
    }
}
