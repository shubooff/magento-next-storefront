<?php
declare(strict_types=1);

namespace Shubo\ContentGraphQl\Plugin;

use Magento\CmsGraphQl\Model\Resolver\DataProvider\Block;
use Magento\Framework\Exception\NoSuchEntityException;
use Shubo\Content\Model\ServedBlock;

/**
 * `cmsBlocks` by identifier answers with the store view's own active block before one for All Store Views (spec 04,
 * section 4.6; D-114, D-119), as Magento's own block loading does. Core takes whichever active block its unordered list
 * returns first, so a store view's block could never replace an All Store Views one, and a shop could not hide an
 * area in one store view by publishing an empty tree there.
 */
class StoreViewBlockFirst
{
    public function __construct(private readonly ServedBlock $served)
    {
    }

    /**
     * @throws NoSuchEntityException
     */
    public function aroundGetBlockByIdentifier(Block $subject, callable $proceed, string $blockIdentifier, int $storeId): array
    {
        $id = $this->served->id($blockIdentifier, $storeId);
        return $id === null ? $proceed($blockIdentifier, $storeId) : $subject->getBlockById($id, $storeId);
    }
}
