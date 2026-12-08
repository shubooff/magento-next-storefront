<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Unit\Model;

use GraphQL\Language\Parser;
use GraphQL\Type\Schema;
use GraphQL\Utils\BuildSchema;
use GraphQL\Validator\DocumentValidator;
use GraphQL\Validator\Rules\NoFragmentCycles;
use PHPUnit\Framework\TestCase;
use Shubo\HeadlessGraphQl\Model\LinkedProductDepth;

class LinkedProductDepthTest extends TestCase
{
    private static ?Schema $schema = null;

    private static function schema(): Schema
    {
        return self::$schema ??= BuildSchema::build(<<<'SDL'
            type Query { products: Products }
            type Products { items: [ProductInterface] }
            interface ProductInterface {
                sku: String
                related_products: [ProductInterface]
                upsell_products: [ProductInterface]
                crosssell_products: [ProductInterface]
            }
            type SimpleProduct implements ProductInterface {
                sku: String
                related_products: [ProductInterface]
                upsell_products: [ProductInterface]
                crosssell_products: [ProductInterface]
            }
            type ConfigurableProduct implements ProductInterface {
                sku: String
                related_products: [ProductInterface]
                upsell_products: [ProductInterface]
                crosssell_products: [ProductInterface]
                variants: [Variant]
            }
            type Variant { product: SimpleProduct }
            SDL);
    }

    /** @return string[] the error messages */
    private function validate(string $query, int $max = 2, array $extraRules = []): array
    {
        $errors = DocumentValidator::validate(
            self::schema(),
            Parser::parse($query),
            [new LinkedProductDepth($max), ...$extraRules]
        );
        return array_map(fn ($error) => $error->getMessage(), $errors);
    }

    private static function nested(string $field, int $levels): string
    {
        return str_repeat("$field { ", $levels) . 'sku' . str_repeat(' }', $levels);
    }

    public function testAllowsNestingUpToTheLimit(): void
    {
        $this->assertSame([], $this->validate('{ products { items { sku } } }'));
        $this->assertSame([], $this->validate('{ products { items { ' . self::nested('related_products', 1) . ' } } }'));
        $this->assertSame([], $this->validate('{ products { items { related_products { upsell_products { sku } } } } }'));
    }

    public function testSiblingsDoNotAddUp(): void
    {
        $query = '{ products { items { related_products { sku } upsell_products { crosssell_products { sku } } '
            . 'crosssell_products { sku } } } }';
        $this->assertSame([], $this->validate($query));
    }

    public function testRefusesTheIssuesQuery(): void
    {
        $query = '{ products { items { ' . self::nested('related_products', 17) . ' } } }';
        $this->assertSame([LinkedProductDepth::errorMessage(2, 17)], $this->validate($query));
    }

    public function testCountsAllThreeFieldsAndAliases(): void
    {
        $query = '{ products { items { a: related_products { b: upsell_products { c: crosssell_products { sku } } } } } }';
        $this->assertSame([LinkedProductDepth::errorMessage(2, 3)], $this->validate($query));
    }

    public function testCountsThroughFragmentsAndOtherFields(): void
    {
        $query = <<<'GQL'
            { products { items { ...Card } } }
            fragment Card on ProductInterface {
                related_products {
                    ... on ConfigurableProduct { variants { product { ...Links } } }
                }
            }
            fragment Links on ProductInterface { upsell_products { related_products { sku } } }
            GQL;
        $this->assertSame([LinkedProductDepth::errorMessage(2, 3)], $this->validate($query));
        $this->assertSame([], $this->validate($query, 3));
    }

    public function testAFragmentCycleEnds(): void
    {
        $query = <<<'GQL'
            { products { items { ...A } } }
            fragment A on ProductInterface { related_products { ...B } }
            fragment B on ProductInterface { related_products { ...A } }
            GQL;
        $messages = $this->validate($query, 2, [new NoFragmentCycles()]);
        $this->assertNotEmpty($messages);
        $this->assertNotContains(LinkedProductDepth::errorMessage(2, 3), $messages);
    }

    public function testASharedFragmentIsWalkedOnce(): void
    {
        // F1 spreads F2 twice, F2 spreads F3 twice, …: without memoising, 2^40 walks.
        $fragments = [];
        for ($i = 1; $i < 40; $i++) {
            $next = $i + 1;
            $fragments[] = "fragment F$i on ProductInterface { ...F$next ...F$next }";
        }
        $fragments[] = 'fragment F40 on ProductInterface { related_products { related_products { related_products { sku } } } }';
        $query = '{ products { items { related_products { ...F1 } } } } ' . implode(' ', $fragments);
        $start = microtime(true);
        $this->assertSame([LinkedProductDepth::errorMessage(2, 4)], $this->validate($query));
        $this->assertLessThan(1.0, microtime(true) - $start);
    }

    public function testAFragmentCountsFromWhereItIsSpread(): void
    {
        $query = <<<'GQL'
            { products { items { ...One related_products { ...One } } } }
            fragment One on ProductInterface { upsell_products { sku } }
            GQL;
        $this->assertSame([], $this->validate($query));
        $this->assertSame([LinkedProductDepth::errorMessage(1, 2)], $this->validate($query, 1));
    }

    public function testLiteralSkipAndIncludeRemoveASelection(): void
    {
        $query = '{ products { items { related_products { related_products { '
            . 'related_products @skip(if: true) { sku } '
            . 'upsell_products @include(if: false) { sku } '
            . '... on SimpleProduct @skip(if: true) { crosssell_products { sku } } sku } } } } }';
        $this->assertSame([], $this->validate($query));
    }

    public function testAConditionOnAVariableStillCounts(): void
    {
        $query = 'query ($deep: Boolean!) { products { items { related_products { related_products { '
            . 'related_products @include(if: $deep) { sku } } } } } }';
        $this->assertSame([LinkedProductDepth::errorMessage(2, 3)], $this->validate($query));
        $query = str_replace('@include(if: $deep)', '@skip(if: false)', $query);
        $this->assertSame([LinkedProductDepth::errorMessage(2, 3)], $this->validate($query));
    }

    public function testZeroDisablesTheRule(): void
    {
        $query = '{ products { items { ' . self::nested('related_products', 17) . ' } } }';
        $this->assertSame([], $this->validate($query, 0));
    }
}
