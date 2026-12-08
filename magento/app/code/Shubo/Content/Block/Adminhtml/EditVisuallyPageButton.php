<?php
declare(strict_types=1);

namespace Shubo\Content\Block\Adminhtml;

use Shubo\Content\Model\EntityType;

class EditVisuallyPageButton extends EditVisuallyButton
{
    protected function type(): EntityType
    {
        return EntityType::Page;
    }

    protected function idParam(): string
    {
        return 'page_id';
    }
}
