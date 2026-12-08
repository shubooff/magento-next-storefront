<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Unit\Model;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Exception\InvalidDocumentException;
use Shubo\Content\Model\TreeValidator;

class TreeValidatorTest extends TestCase
{
    private TreeValidator $validator;

    protected function setUp(): void
    {
        $this->validator = new TreeValidator();
    }

    public function testAcceptsTheEmptyTree(): void
    {
        $this->validator->validate(TreeValidator::EMPTY_TREE);
        $this->addToAssertionCount(1);
    }

    public function testAcceptsSlotsZonesAndListsOfPlainObjects(): void
    {
        $tree = [
            'root' => ['props' => ['title' => 'Home', 'header' => [['type' => 'UspBar', 'props' => ['id' => 'UspBar-1']]]]],
            'content' => [
                ['type' => 'Hero', 'props' => ['id' => 'Hero-1', 'title' => 'Hi']],
                ['type' => 'Columns', 'props' => [
                    'id' => 'Columns-1',
                    'left' => [['type' => 'RichText', 'props' => ['id' => 'RichText-1', 'html' => '<p>x</p>']]],
                    'right' => [],
                ]],
                ['type' => 'ProductCarousel', 'props' => [
                    'id' => 'ProductCarousel-1',
                    'products' => [['sku' => 'A', 'id' => 1, 'name' => 'A']],
                ]],
                ['type' => 'Faq', 'props' => ['id' => 'Faq-1', 'items' => [['question' => 'q', 'answer' => 'a']]]],
                ['type' => 'Grid', 'props' => [
                    'id' => 'Grid-1',
                    'columns' => [['span' => 2, 'content' => [['type' => 'Banner', 'props' => ['id' => 'Banner-2']]]]],
                ]],
            ],
            'zones' => ['Columns-1:extra' => [['type' => 'Banner', 'props' => ['id' => 'Banner-1']]]],
        ];
        $this->validator->validate(json_encode($tree, JSON_THROW_ON_ERROR));
        $this->addToAssertionCount(1);
    }

    /**
     * @return array<string, array{0: string, 1: string}>
     */
    public static function invalidTrees(): array
    {
        $block = fn (string $id, array $props = []) => ['type' => 'Hero', 'props' => ['id' => $id] + $props];
        $tree = fn (array $content, array $extra = []) => json_encode(
            ['root' => ['props' => new \stdClass()], 'content' => $content] + $extra,
            JSON_THROW_ON_ERROR
        );
        return [
            'not JSON' => ['{"root":', 'not valid JSON'],
            'a list' => ['[]', 'must be an object'],
            'no root' => ['{"content":[]}', '"root" object'],
            'root is a list' => ['{"root":[],"content":[]}', '"root" object'],
            'props is a list' => ['{"root":{"props":[]},"content":[]}', '"root.props"'],
            'no content' => ['{"root":{}}', '"content" list'],
            'content is an object' => ['{"root":{},"content":{}}', '"content" list'],
            'unknown key' => ['{"root":{},"content":[],"extra":1}', 'Unknown key "extra"'],
            'not a block' => [$tree([['props' => ['id' => 'a']]]), 'content[0] must be a block'],
            'type not a string' => [$tree([['type' => 3, 'props' => ['id' => 'a']]]), 'needs a "type"'],
            'no id' => [$tree([['type' => 'Hero', 'props' => new \stdClass()]]), 'needs a "props.id"'],
            'duplicate id' => [$tree([$block('a'), $block('a')]), 'Block id "a" is used more than once'],
            'duplicate id in a slot' => [
                $tree([$block('a', ['slot' => [$block('b', ['inner' => [$block('a')]])]])]),
                'Block id "a" is used more than once',
            ],
            'block in a slot without an id' => [
                $tree([$block('a', ['slot' => [['type' => 'Hero', 'props' => ['title' => 'x']]]])]),
                'content[0].props.slot[0] needs a "props.id"',
            ],
            'duplicate id in a zone' => [
                $tree([$block('a')], ['zones' => ['a:z' => [$block('a')]]]),
                'Block id "a" is used more than once',
            ],
            'duplicate id in a slot inside an array field' => [
                $tree([$block('a'), $block('cols', ['columns' => [['width' => 1, 'content' => [$block('a')]]]])]),
                'Block id "a" is used more than once',
            ],
            'block without an id in an array field' => [
                $tree([$block('cols', ['columns' => [['content' => [['type' => 'Hero', 'props' => ['x' => 1]]]]]])]),
                'content[0].props.columns[0].content[0] needs a "props.id"',
            ],
            'duplicate id in an object field' => [
                $tree([$block('a', ['layout' => ['main' => [$block('a')]]])]),
                'Block id "a" is used more than once',
            ],
            'duplicate id in a root slot' => [
                json_encode(
                    ['root' => ['props' => ['header' => [$block('a')]]], 'content' => [$block('a')]],
                    JSON_THROW_ON_ERROR
                ),
                'Block id "a" is used more than once',
            ],
            'block in a root slot without a type' => [
                json_encode(['root' => ['props' => ['header' => [['type' => '', 'props' => ['id' => 'h']]]]], 'content' => []], JSON_THROW_ON_ERROR),
                'root.props.header[0] needs a "type"',
            ],
            'zone not a list' => [$tree([], ['zones' => ['a:z' => 1]]), 'Zone "a:z" must be a list'],
        ];
    }

    #[DataProvider('invalidTrees')]
    public function testRejects(string $json, string $message): void
    {
        $this->expectException(InvalidDocumentException::class);
        $this->expectExceptionMessage($message);
        $this->validator->validate($json);
    }

    public function testRejectsATreeAboveTwoMebibytes(): void
    {
        $content = [];
        for ($i = 0; strlen(json_encode($content)) <= TreeValidator::MAX_BYTES; $i++) {
            $content[] = ['type' => 'RichText', 'props' => ['id' => 'b' . $i, 'html' => str_repeat('x', 4096)]];
        }
        $json = json_encode(['root' => new \stdClass(), 'content' => $content], JSON_THROW_ON_ERROR);
        $this->expectException(InvalidDocumentException::class);
        $this->expectExceptionMessage('larger than');
        $this->validator->validate($json);
    }
}
