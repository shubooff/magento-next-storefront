<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Plugin;

use GraphQL\Validator\DocumentValidator;
use Magento\Framework\GraphQl\Query\QueryProcessor;
use Shubo\HeadlessGraphQl\Model\LinkedProductDepth;

/**
 * Adds the linked-product depth rule (#149) to webonyx's validation rules before each query runs.
 * Not through core's QueryComplexityLimiter, which Magento applies only outside developer mode.
 */
class LinkedProductDepthLimit
{
    public function __construct(private readonly int $maxDepth = 2)
    {
    }

    /**
     * @SuppressWarnings(PHPMD.UnusedFormalParameter)
     */
    public function beforeProcess(QueryProcessor $subject): void
    {
        // Keyed by the rule's name, so adding it on every request replaces rather than accumulates.
        DocumentValidator::addRule(new LinkedProductDepth($this->maxDepth));
    }
}
