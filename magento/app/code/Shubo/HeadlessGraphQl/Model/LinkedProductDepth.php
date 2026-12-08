<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Model;

use GraphQL\Error\Error;
use GraphQL\Language\AST\BooleanValueNode;
use GraphQL\Language\AST\FieldNode;
use GraphQL\Language\AST\FragmentDefinitionNode;
use GraphQL\Language\AST\FragmentSpreadNode;
use GraphQL\Language\AST\InlineFragmentNode;
use GraphQL\Language\AST\Node;
use GraphQL\Language\AST\NodeKind;
use GraphQL\Language\AST\OperationDefinitionNode;
use GraphQL\Language\AST\SelectionSetNode;
use GraphQL\Validator\QueryValidationContext;
use GraphQL\Validator\Rules\QuerySecurityRule;

/**
 * Refuses documents that nest the linked-product lists (related, upsell, cross-sell) deeper than a
 * limit (#149). Each level multiplies the products loaded by the number of links per product, so 17
 * nested `related_products` exhausted PHP's memory while staying under Magento's `queryDepth` of 20.
 * Counted along every path, through fragments; other fields between two of them do not reset it.
 */
class LinkedProductDepth extends QuerySecurityRule
{
    public const FIELDS = ['related_products', 'upsell_products', 'crosssell_products'];

    /** @var array<string, bool> fragments on the current path, so a cycle ends the walk */
    private array $onPath = [];

    /**
     * Each fragment's own nesting, counted from 0, so a fragment spread many times (F1 spreads F2 twice,
     * F2 spreads F3 twice, …) is walked once instead of once per path: 2^n walks for n fragments.
     *
     * @var array<string, int>
     */
    private array $fragmentDepth = [];

    public function __construct(private readonly int $maxDepth)
    {
        $this->checkIfGreaterOrEqualToZero('maxDepth', $maxDepth);
    }

    public function getName(): string
    {
        return 'ShuboLinkedProductDepth';
    }

    public function getVisitor(QueryValidationContext $context): array
    {
        $this->onPath = [];
        $this->fragmentDepth = [];
        return $this->invokeIfNeeded(
            $context,
            [
                NodeKind::OPERATION_DEFINITION => [
                    'leave' => function (OperationDefinitionNode $operation) use ($context): void {
                        $depth = $this->selectionDepth($operation, 0);
                        if ($depth > $this->maxDepth) {
                            $context->reportError(new Error(self::errorMessage($this->maxDepth, $depth)));
                        }
                    },
                ],
            ]
        );
    }

    public static function errorMessage(int $max, int $depth): string
    {
        return sprintf(
            'Related, upsell and cross-sell products may be nested %d levels deep, but this query nests them %d levels deep.',
            $max,
            $depth
        );
    }

    protected function isEnabled(): bool
    {
        return $this->maxDepth !== self::DISABLED;
    }

    /**
     * The deepest linked-product nesting below this node's selection set.
     *
     * @param OperationDefinitionNode|FieldNode|InlineFragmentNode|FragmentDefinitionNode $node
     */
    private function selectionDepth(Node $node, int $depth): int
    {
        $max = $depth;
        if (!$node->selectionSet instanceof SelectionSetNode) {
            return $max;
        }
        foreach ($node->selectionSet->selections as $child) {
            if (self::excludedByLiteral($child)) {
                continue;
            }
            if ($child instanceof FieldNode) {
                $childDepth = in_array($child->name->value, self::FIELDS, true) ? $depth + 1 : $depth;
                $max = max($max, $this->selectionDepth($child, $childDepth));
            } elseif ($child instanceof InlineFragmentNode) {
                $max = max($max, $this->selectionDepth($child, $depth));
            } elseif ($child instanceof FragmentSpreadNode) {
                $fragment = $this->getFragment($child);
                if ($fragment === null) {
                    continue;
                }
                $name = $fragment->name->value;
                if (isset($this->onPath[$name])) {
                    // A fragment cycle (core's NoFragmentCycles reports it); never recurse forever.
                    continue;
                }
                if (!isset($this->fragmentDepth[$name])) {
                    $this->onPath[$name] = true;
                    $this->fragmentDepth[$name] = $this->selectionDepth($fragment, 0);
                    unset($this->onPath[$name]);
                }
                $max = max($max, $depth + $this->fragmentDepth[$name]);
            }
        }
        return $max;
    }

    /**
     * Whether `@skip(if: true)` or `@include(if: false)` with a literal removes this selection. A condition
     * on a variable still counts: validation runs before variables are applied, so its value is unknown.
     *
     * @param FieldNode|InlineFragmentNode|FragmentSpreadNode $selection
     */
    private static function excludedByLiteral(Node $selection): bool
    {
        foreach ($selection->directives as $directive) {
            $name = $directive->name->value;
            if ($name !== 'skip' && $name !== 'include') {
                continue;
            }
            foreach ($directive->arguments as $argument) {
                if ($argument->name->value === 'if' && $argument->value instanceof BooleanValueNode
                    && $argument->value->value === ($name === 'skip')) {
                    return true;
                }
            }
        }
        return false;
    }
}
