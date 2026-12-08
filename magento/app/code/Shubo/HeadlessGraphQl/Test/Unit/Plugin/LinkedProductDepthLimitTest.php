<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Unit\Plugin;

use GraphQL\Language\Parser;
use GraphQL\Utils\BuildSchema;
use GraphQL\Validator\DocumentValidator;
use Magento\Framework\GraphQl\Query\QueryProcessor;
use PHPUnit\Framework\TestCase;
use Shubo\HeadlessGraphQl\Model\LinkedProductDepth;
use Shubo\HeadlessGraphQl\Plugin\LinkedProductDepthLimit;

class LinkedProductDepthLimitTest extends TestCase
{
    protected function tearDown(): void
    {
        DocumentValidator::removeRule(new LinkedProductDepth(1));
    }

    public function testAddsTheRuleOnceWithTheConfiguredLimit(): void
    {
        $plugin = new LinkedProductDepthLimit(3);
        $subject = $this->createStub(QueryProcessor::class);
        $plugin->beforeProcess($subject);
        $plugin->beforeProcess($subject);

        $rules = array_filter(
            DocumentValidator::allRules(),
            fn ($rule) => $rule instanceof LinkedProductDepth
        );
        $this->assertCount(1, $rules);
        $rule = reset($rules);
        $this->assertSame('ShuboLinkedProductDepth', $rule->getName());
        $this->assertSame(
            LinkedProductDepth::errorMessage(3, 4),
            DocumentValidator::validate(
                BuildSchema::build(
                    'type Query { p: P } type P { sku: String related_products: [P] }'
                ),
                Parser::parse(
                    '{ p { related_products { related_products { related_products { related_products { sku } } } } } }'
                ),
                [$rule]
            )[0]->getMessage()
        );
    }
}
