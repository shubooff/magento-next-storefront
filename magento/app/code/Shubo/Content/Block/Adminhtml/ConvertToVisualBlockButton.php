<?php
declare(strict_types=1);

namespace Shubo\Content\Block\Adminhtml;

use Shubo\Content\Model\EntityType;

class ConvertToVisualBlockButton extends ConvertToVisualButton
{
    protected function type(): EntityType
    {
        return EntityType::Block;
    }

    protected function idParam(): string
    {
        return 'block_id';
    }
}
