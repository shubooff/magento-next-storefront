<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Data;

use Shubo\Content\Api\Data\UploadedMediaInterface;

final class UploadedMedia implements UploadedMediaInterface
{
    public function __construct(
        private readonly string $path,
        private readonly int $width,
        private readonly int $height,
        private readonly string $mime,
        private readonly int $size
    ) {
    }

    public function getPath(): string
    {
        return $this->path;
    }

    public function getWidth(): int
    {
        return $this->width;
    }

    public function getHeight(): int
    {
        return $this->height;
    }

    public function getMime(): string
    {
        return $this->mime;
    }

    public function getSize(): int
    {
        return $this->size;
    }
}
