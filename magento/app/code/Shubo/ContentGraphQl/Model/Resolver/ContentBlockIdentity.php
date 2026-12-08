<?php
declare(strict_types=1);

namespace Shubo\ContentGraphQl\Model\Resolver;

use Magento\Cms\Api\Data\BlockInterface;
use Magento\Cms\Model\Block;
use Magento\Framework\GraphQl\Query\Resolver\IdentityInterface;

/**
 * The cache tags of a product's content block, as core gives a `cmsBlocks` answer: `cms_b`, `cms_b_<id>` and
 * `cms_b_<identifier>`. Without them a publish of the block would not purge the cached product response (spec 04,
 * section 3.2, the same problem as core's `category { cms_block }`).
 */
class ContentBlockIdentity implements IdentityInterface
{
    /**
     * @param array<string, mixed> $resolvedData
     * @return string[]
     */
    public function getIdentities(array $resolvedData): array
    {
        if (empty($resolvedData[BlockInterface::BLOCK_ID])) {
            return [];
        }
        $tags = [Block::CACHE_TAG, sprintf('%s_%s', Block::CACHE_TAG, $resolvedData[BlockInterface::BLOCK_ID])];
        if (!empty($resolvedData[BlockInterface::IDENTIFIER])) {
            $tags[] = sprintf('%s_%s', Block::CACHE_TAG, $resolvedData[BlockInterface::IDENTIFIER]);
        }
        return $tags;
    }
}
