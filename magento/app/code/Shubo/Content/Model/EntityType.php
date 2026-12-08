<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Framework\Exception\NoSuchEntityException;

/**
 * The two kinds of CMS entity that can hold a block tree. The value is what the `entity_type` column stores; URLs
 * spell it with a hyphen (spec 04, section 3.3).
 */
enum EntityType: string
{
    case Page = 'cms_page';
    case Block = 'cms_block';

    /**
     * @throws NoSuchEntityException for anything but `cms-page` and `cms-block`
     */
    public static function fromUrl(string $type): self
    {
        return match ($type) {
            'cms-page' => self::Page,
            'cms-block' => self::Block,
            default => throw new NoSuchEntityException(__('Unknown content type "%1".', $type)),
        };
    }

    public function urlName(): string
    {
        return str_replace('_', '-', $this->value);
    }

    /** The ACL resource that allows the action on this kind of entity (spec 04, section 3.4). */
    public function resource(Action $action): string
    {
        return sprintf('Shubo_Content::%s_%s', $this === self::Page ? 'page' : 'block', $action->value);
    }
}
