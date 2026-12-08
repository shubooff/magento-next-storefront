<?php
declare(strict_types=1);

namespace Shubo\Content\Api\Data;

interface UploadedMediaInterface
{
    /**
     * Relative to the media folder: `wysiwyg/storefront/<2 hex>/<name>-<16 hex>.<jpg|png|gif|webp>`.
     *
     * @return string
     */
    public function getPath(): string;

    /**
     * @return int
     */
    public function getWidth(): int;

    /**
     * @return int
     */
    public function getHeight(): int;

    /**
     * @return string
     */
    public function getMime(): string;

    /**
     * Bytes.
     *
     * @return int
     */
    public function getSize(): int;
}
