<?php
declare(strict_types=1);

namespace Shubo\Content\Block\Adminhtml;

use Shubo\Content\Model\EntityType;

class SaveAndEditVisuallyPageButton extends SaveAndEditVisuallyButton
{
    protected function type(): EntityType
    {
        return EntityType::Page;
    }

    protected function idParam(): string
    {
        return 'page_id';
    }

    protected function form(): string
    {
        return 'cms_page_form';
    }
}
