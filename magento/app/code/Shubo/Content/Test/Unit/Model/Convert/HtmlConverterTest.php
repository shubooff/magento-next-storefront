<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Unit\Model\Convert;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Shubo\Content\Model\Convert\HtmlConverter;

/**
 * Convert to visual's HTML to blocks (spec 04, section 3.6), without Magento: directives, unwrapped layout, the
 * leaves in order, the RichText bodies as Puck's rich-text field writes them, the limits and the report.
 */
class HtmlConverterTest extends TestCase
{
    private const MEDIA = 'https://api.shop.test/media/';
    private const LINK = 'target="" rel="noopener noreferrer nofollow"';
    private const BLANK = 'target="_blank" rel="noopener noreferrer nofollow"';

    private function converter(): HtmlConverter
    {
        $count = [];
        return new HtmlConverter(
            self::MEDIA,
            [self::MEDIA, 'http://api.shop.test/media/', 'https://cdn.shop.test/media/'],
            ['shop.test', 'www.shop.test'],
            static function (string $type) use (&$count): string {
                $count[$type] = ($count[$type] ?? 0) + 1;
                return $type . '-' . $count[$type];
            }
        );
    }

    /** @return array{0: array<int, array<string, mixed>>, 1: string[]} blocks, report */
    private function convert(string $html): array
    {
        $conversion = $this->converter()->convert($html);
        return [$conversion->blocks, $conversion->report->items()];
    }

    private static function rich(string $id, string $body): array
    {
        return ['type' => 'RichText', 'props' => ['id' => $id, 'body' => $body]];
    }

    private static function image(string $id, string $source, string $alt = '', string $caption = '', ?string $link = null): array
    {
        return [
            'type' => 'Image',
            'source' => $source,
            'props' => [
                'id' => $id,
                'image' => ['alt' => $alt],
                'caption' => $caption,
                'link' => $link === null ? null : ['kind' => 'url', 'url' => $link],
            ],
        ];
    }

    public function testMagentosWysiwygPage(): void
    {
        $html = <<<'HTML'
<p>Intro with <a href="{{store url="about-us"}}">a link</a>, <strong>bold</strong> and&nbsp;more.</p>
<p><img src="{{media url=&quot;wysiwyg/shirt.jpg&quot;}}" alt="A shirt" width="600" height="400"></p>
<h2>Sizes</h2>
<table border="1" style="width: 100%;">
<tbody>
<tr><th>Size</th><th>Chest (cm)</th></tr>
<tr><td>S</td><td>90</td></tr>
<tr><td>M</td><td>96</td></tr>
</tbody>
</table>
<p>{{widget type="Magento\CatalogWidget\Block\Product\ProductsList" products_count="4"}}</p>
HTML;
        [$blocks, $report] = $this->convert($html);
        self::assertSame([
            self::rich('RichText-1', '<p>Intro with <a ' . self::LINK . ' href="/about-us">a link</a>, <strong>bold</strong> and&nbsp;more.</p>'),
            self::image('Image-1', 'wysiwyg/shirt.jpg', 'A shirt'),
            self::rich('RichText-2', '<h2>Sizes</h2>'),
            ['type' => 'SpecTable', 'props' => [
                'id' => 'SpecTable-1',
                'heading' => '',
                'caption' => '',
                'columns' => [['label' => 'Size'], ['label' => 'Chest (cm)']],
                'rows' => [['cells' => [['value' => 'S'], ['value' => '90']]], ['cells' => [['value' => 'M'], ['value' => '96']]]],
            ]],
        ], $blocks);
        self::assertSame(['The {{widget}} directive (Magento\CatalogWidget\Block\Product\ProductsList)'], $report);
    }

    public function testAPageBuilderPage(): void
    {
        $html = <<<'HTML'
<style>#html-body [data-pb-style=A1B2C3]{justify-content:flex-start;display:flex;flex-direction:column}</style><div data-content-type="row" data-appearance="contained" data-element="main"><div data-enable-parallax="0" data-parallax-speed="0.5" data-background-images="{\&quot;desktop_image\&quot;:\&quot;{{media url=wysiwyg/bg.jpg}}\&quot;}" data-background-type="image" data-element="inner" data-pb-style="A1B2C3"><div class="pagebuilder-column-group" data-background-images="{}" data-content-type="column-group" data-appearance="default" data-grid-size="12" data-element="main"><div class="pagebuilder-column-line" data-content-type="column-line" data-element="main"><div class="pagebuilder-column" data-content-type="column" data-appearance="full-height" data-background-images="{}" data-element="main"><h2 data-content-type="heading" data-appearance="default" data-element="main">Our story</h2><div data-content-type="text" data-appearance="default" data-element="main"><p>We make <em>linen</em> shirts in <a href="https://shop.test/about-us" target="_blank">our studio</a>.</p>
<ul>
<li>Washed</li>
<li>Pre-shrunk</li>
</ul></div></div><div class="pagebuilder-column" data-content-type="column" data-appearance="full-height" data-background-images="{}" data-element="main"><figure data-content-type="image" data-appearance="full-width" data-element="main"><a href="{{store url="linen"}}" target="" data-link-type="default" title="" data-element="link"><img class="pagebuilder-mobile-hidden" src="{{media url=wysiwyg/linen.jpg}}" alt="Linen" title="" data-element="desktop_image"><img class="pagebuilder-mobile-only" src="{{media url=wysiwyg/linen-phone.jpg}}" alt="Linen" title="" data-element="mobile_image"></a><figcaption data-element="caption">Washed linen</figcaption></figure></div></div></div></div></div><div data-content-type="row" data-appearance="contained" data-element="main"><div data-element="inner"><div data-content-type="text" data-appearance="default" data-element="main"><table><thead><tr><th>Care</th><th>How</th></tr></thead><tbody><tr><td>Wash</td><td>40 °C</td></tr></tbody></table></div><div data-content-type="products" data-appearance="grid" data-element="main">{{widget type="Magento\CatalogWidget\Block\Product\ProductsList" template="Magento_CatalogWidget::product/widget/content/grid.phtml"}}</div></div></div>
HTML;
        [$blocks, $report] = $this->convert($html);
        self::assertSame([
            self::rich('RichText-1', '<h2>Our story</h2><p>We make <em>linen</em> shirts in <a ' . self::BLANK . ' href="https://shop.test/about-us">our studio</a>.</p><ul><li><p>Washed</p></li><li><p>Pre-shrunk</p></li></ul>'),
            self::image('Image-1', 'wysiwyg/linen.jpg', 'Linen', 'Washed linen', '/linen'),
            ['type' => 'SpecTable', 'props' => [
                'id' => 'SpecTable-1',
                'heading' => '',
                'caption' => '',
                'columns' => [['label' => 'Care'], ['label' => 'How']],
                'rows' => [['cells' => [['value' => 'Wash'], ['value' => '40 °C']]]],
            ]],
        ], $blocks);
        self::assertSame([
            'The {{widget}} directive (Magento\CatalogWidget\Block\Product\ProductsList)',
            'The column layout',
            'A Page Builder product list',
        ], $report);
    }

    /** @return array<string, array{string, string}> */
    public static function richText(): array
    {
        return [
            'marks in TipTap order, code alone' => [
                '<p><u><s><i><b>all</b></i></s></u> <b><code>c</code></b></p>',
                '<p><strong><em><s><u>all</u></s></em></strong> <code>c</code></p>',
            ],
            'adjacent marks stay open' => [
                '<p><b>a</b><b><i>b</i></b> <a href="/x"><b>c</b></a><b><a href="/x">d</a></b></p>',
                '<p><strong>a<em>b</em></strong> <a ' . self::LINK . ' href="/x"><strong>cd</strong></a></p>',
            ],
            'white space as shown' => [
                "<p>\n  one   two <br>  three\t</p><p>   </p><p>&nbsp;</p>",
                '<p>one two<br>three</p><p>&nbsp;</p>',
            ],
            'loose text becomes a paragraph' => [
                '<div>loose <b>text</b><p>para</p>tail</div>',
                '<p>loose <strong>text</strong></p><p>para</p><p>tail</p>',
            ],
            'lists, nested, numbered' => [
                '<ol start="3"><li>three<ul><li>a</li></ul></li><li><p>four</p><p>more</p></li></ol>',
                '<ol start="3"><li><p>three</p><ul><li><p>a</p></li></ul></li><li><p>four</p><p>more</p></li></ol>',
            ],
            'a list item without a paragraph first' => [
                '<ul><li><h3>Head</h3></li><li></li></ul>',
                '<ul><li><p></p><h3>Head</h3></li><li><p></p></li></ul>',
            ],
            'quote, code block, rule' => [
                "<blockquote>Said <i>so</i></blockquote><pre>a &lt; b\n  c</pre><hr>",
                "<blockquote><p>Said <em>so</em></p></blockquote><pre><code>a &lt; b\n  c</code></pre><hr>",
            ],
            'escaping, attributes dropped' => [
                '<p class="x" style="color:red" data-x="1">5 &gt; 3 &amp; "q" <a href="/a?b=1&amp;c=&quot;d&quot;" class="btn" title="t">l</a></p>',
                '<p>5 &gt; 3 &amp; "q" <a ' . self::LINK . ' href="/a?b=1&amp;c=&quot;d&quot;">l</a></p>',
            ],
            'unsafe links lose the link, keep the text' => [
                '<p><a href="javascript:alert(1)">x</a> <a href="//evil.test/">y</a> <a href="mailto:a@b.test">z</a></p>',
                '<p>x y <a ' . self::LINK . ' href="mailto:a@b.test">z</a></p>',
            ],
            'spans, fonts and unknown elements keep their text' => [
                '<p><span style="font-weight:bold">s</span><font color="red">f</font><sup>2</sup><custom-x>c</custom-x></p>',
                '<p>sf2c</p>',
            ],
            'a line break keeps the marks around it' => [
                '<p><b>bold<br>break</b></p>',
                '<p><strong>bold<br>break</strong></p>',
            ],
            'headings from h1 to h6, empty ones dropped' => [
                '<h1>1</h1><h4> </h4><h6>6</h6>',
                '<h1>1</h1><h6>6</h6>',
            ],
        ];
    }

    #[DataProvider('richText')]
    public function testRichTextAsPuckWritesIt(string $html, string $body): void
    {
        [$blocks, $report] = $this->convert($html);
        self::assertSame([self::rich('RichText-1', $body)], $blocks);
        self::assertSame([], $report);
    }

    public function testAnImageInsideTextSplitsTheRunAndKeepsTheNumbering(): void
    {
        [$blocks] = $this->convert(
            '<p>Before <a href="/x"><img src="/media/wysiwyg/a.png" alt=""></a> after</p>'
            . '<ol><li>one</li><li>two <img src="http://api.shop.test/media/wysiwyg/b.png"> more</li><li>three</li></ol>'
        );
        self::assertSame([
            self::rich('RichText-1', '<p>Before</p>'),
            self::image('Image-1', 'wysiwyg/a.png', '', '', '/x'),
            self::rich('RichText-2', '<p>after</p><ol><li><p>one</p></li><li><p>two</p></li></ol>'),
            self::image('Image-2', 'wysiwyg/b.png'),
            self::rich('RichText-3', '<ol start="2"><li><p>more</p></li><li><p>three</p></li></ol>'),
        ], $blocks);
    }

    public function testImagesOffTheMediaHostOrOutsideItAreListed(): void
    {
        [$blocks, $report] = $this->convert(
            '<p><img src="https://elsewhere.test/media/a.png"><img src="/media/../app/etc/env.php"><img src="/media/wysiwyg%2f..%2fx.png">'
            . '<img src="/pub/static/x.png"><img src="data:image/png;base64,AAAA"><img src="https://cdn.shop.test/media/wysiwyg/ok%20name.png"></p>'
        );
        self::assertSame([self::image('Image-1', 'wysiwyg/ok name.png')], $blocks);
        self::assertSame([
            'An image not on the media host (https://elsewhere.test/media/a.png)',
            'An image not on the media host (/media/../app/etc/env.php)',
            'An image not on the media host (/media/wysiwyg%2f..%2fx.png)',
            'An image not on the media host (/pub/static/x.png)',
            'An image not on the media host (data:image/png;base64,AAAA)',
        ], $report);
    }

    public function testLimitsAreMetOrListed(): void
    {
        $alt = str_repeat('é', 301);
        $caption = str_repeat('c', 301);
        [$blocks, $report] = $this->convert(
            '<figure><img src="/media/wysiwyg/a.png" alt="' . $alt . '"><figcaption>' . $caption . '</figcaption></figure>'
            . '<table><tr><td>' . implode('</td><td>', range(1, 9)) . '</td></tr></table>'
            . '<table><tr><th>a</th></tr><tr><td colspan="2">x</td></tr></table>'
            . '<table><tr><th>A</th></tr><tr><td><a href="/x">linked</a></td></tr></table>'
        );
        self::assertSame([
            self::image('Image-1', 'wysiwyg/a.png', str_repeat('é', 300)),
            self::rich('RichText-1', '<p>' . $caption . '</p>'),
            ['type' => 'SpecTable', 'props' => [
                'id' => 'SpecTable-1', 'heading' => '', 'caption' => '',
                'columns' => [['label' => 'A']], 'rows' => [['cells' => [['value' => 'linked']]]],
            ]],
        ], $blocks);
        self::assertSame([
            'The text alternative of a.png, cut to 300 characters',
            'A table without a heading row: its first row became the column headings',
            'A table that does not fit a spec table: it needs 1 to 8 columns',
            'A table that does not fit a spec table: it has merged cells',
            'A link in a table cell',
        ], $report);
    }

    public function testOnlyThePublicMediaFoldersAreCopied(): void
    {
        [$blocks, $report] = $this->convert(
            '<p><img src="/media/customer/a/b/photo.jpg"><img src="/media/custom_options/quote/x/y.jpg">'
            . '<img src="/media/downloadable/files/links/a.png"><img src="/media/import/a.png"><img src="/media/wysiwyg/.thumbs/a.png">'
            . '<img src="/media/a.png"><img src="/media/catalog/product/a/b/shirt.jpg"><img src="/media/wysiwyg/ok.png"></p>'
        );
        self::assertSame([self::image('Image-1', 'catalog/product/a/b/shirt.jpg'), self::image('Image-2', 'wysiwyg/ok.png')], $blocks);
        self::assertSame([
            'An image outside the public media folders (/media/customer/a/b/photo.jpg)',
            'An image outside the public media folders (/media/custom_options/quote/x/y.jpg)',
            'An image outside the public media folders (/media/downloadable/files/links/a.png)',
            'An image outside the public media folders (/media/import/a.png)',
            'An image outside the public media folders (/media/wysiwyg/.thumbs/a.png)',
            'An image outside the public media folders (/media/a.png)',
        ], $report);
    }

    public function testASingleQuotedTransKeepsItsText(): void
    {
        [$blocks, $report] = $this->convert("<p>{{trans 'Hello there'}} and {{trans \"Bye\"}}</p>");
        self::assertSame([self::rich('RichText-1', '<p>Hello there and Bye</p>')], $blocks);
        self::assertSame([], $report);
    }

    /** @return array<string, array{string, string}> */
    public static function blocksInsideInlineElements(): array
    {
        return [
            'paragraphs in a span' => ['<span><p>One</p><p>Two</p></span>', '<p>One</p><p>Two</p>'],
            'old font around a list' => ['<font face="Arial"><ul><li>a</li><li>b</li></ul></font>', '<ul><li><p>a</p></li><li><p>b</p></li></ul>'],
            'a linked card keeps its link on each block' => [
                '<a href="/x"><div><h3>Title</h3><p>Text</p></div></a>',
                '<h3><a ' . self::LINK . ' href="/x">Title</a></h3><p><a ' . self::LINK . ' href="/x">Text</a></p>',
            ],
            'bold around paragraphs' => ['<b><p>One</p>loose</b>', '<p><strong>One</strong></p><p><strong>loose</strong></p>'],
            'a block inside a heading is a line of its own' => ['<h2>Head<div>line</div>more</h2>', '<h2>Head<br>line<br>more</h2>'],
        ];
    }

    #[DataProvider('blocksInsideInlineElements')]
    public function testBlocksInsideInlineElementsKeepTheirStructure(string $html, string $body): void
    {
        [$blocks, $report] = $this->convert($html);
        self::assertSame([self::rich('RichText-1', $body)], $blocks);
        self::assertSame([], $report);
    }

    public function testATableInsideAnInlineElementIsASpecTable(): void
    {
        [$blocks] = $this->convert('<font><table><tr><th>A</th></tr><tr><td>1</td></tr></table></font>');
        self::assertSame(['SpecTable'], array_column($blocks, 'type'));
    }

    public function testCommentsAndDroppedElementsInAListMakeNoBullet(): void
    {
        [$blocks, $report] = $this->convert(
            '<ul><!--[if !supportLists]--><li>a</li><!--[endif]--><script>x()</script><style>p{}</style>'
            . '<li>b</li><span> </span>loose</ul>'
        );
        self::assertSame([self::rich('RichText-1', '<ul><li><p>a</p></li><li><p>b</p></li><li><p>loose</p></li></ul>')], $blocks);
        self::assertSame(['A script'], $report);
    }

    public function testAFigureKeepsItsCaptionAndTheRestOfItsContent(): void
    {
        [$blocks, $report] = $this->convert(
            '<figure><img src="https://elsewhere.test/a.jpg"><figcaption>Off-host <b>caption</b></figcaption></figure>'
            . '<figure><img src="/media/wysiwyg/one.jpg"><img src="/media/wysiwyg/two.jpg"><p>Beside</p><figcaption>Both</figcaption></figure>'
        );
        self::assertSame([
            self::rich('RichText-1', '<p>Off-host <strong>caption</strong></p>'),
            self::image('Image-1', 'wysiwyg/one.jpg', '', 'Both'),
            self::image('Image-2', 'wysiwyg/two.jpg'),
            self::rich('RichText-2', '<p>Beside</p>'),
        ], $blocks);
        self::assertSame(['An image not on the media host (https://elsewhere.test/a.jpg)'], $report);
    }

    public function testNestedTabsAreWrittenOnce(): void
    {
        [$blocks] = $this->convert(
            '<div data-content-type="tabs"><div data-content-type="tab-item" data-tab-name="Outer">'
            . '<p>outer</p><div data-content-type="tabs"><div data-content-type="tab-item" data-tab-name="Inner"><p>inner</p></div></div>'
            . '</div></div>'
        );
        self::assertSame([self::rich('RichText-1', '<h3>Outer</h3><p>outer</p><h3>Inner</h3><p>inner</p>')], $blocks);
    }

    public function testALinkOnCodeTextIsListed(): void
    {
        [$blocks, $report] = $this->convert('<p><a href="/docs"><code>npm i</code></a></p>');
        self::assertSame([self::rich('RichText-1', '<p><code>npm i</code></p>')], $blocks);
        self::assertSame(['The link of code text "npm i" (/docs)'], $report);
    }

    public function testLongTextIsSplitBetweenElementsAndAnElementTooLongIsListed(): void
    {
        $paragraph = '<p>' . str_repeat('x', 30_000) . '</p>';
        [$blocks, $report] = $this->convert($paragraph . $paragraph . '<p>' . str_repeat('y', 50_001) . '</p>');
        self::assertSame([self::rich('RichText-1', $paragraph), self::rich('RichText-2', $paragraph)], $blocks);
        self::assertSame(['A text section longer than 50,000 characters'], $report);
    }

    public function testWhatNoBlockCarriesIsListedOnce(): void
    {
        [$blocks, $report] = $this->convert(
            '<iframe src="https://maps.test"></iframe><script>x()</script><form><input name="q"></form>'
            . '<div data-content-type="tabs"><ul data-element="navigation"><li><a href="#t1">One</a></li></ul>'
            . '<div data-element="content"><div data-content-type="tab-item" data-tab-name="One" id="t1"><p>first</p></div>'
            . '<div data-content-type="tab-item" data-tab-name="Two"><p>second</p></div></div></div>'
            . '<div data-content-type="buttons"><div data-content-type="button-item"><a href="/x">Go</a></div></div>'
            . '{{block id="footer"}}{{var store.name}}{{trans "Hello %1" name=$x}}'
        );
        self::assertSame([self::rich('RichText-1', '<h3>One</h3><p>first</p><h3>Two</h3><p>second</p><p>Hello %1</p>')], $blocks);
        self::assertSame([
            'The {{block}} directive (footer)',
            'The {{var}} directive',
            'An embedded frame (iframe)',
            'A script',
            'A form',
            'The tabs',
            'Page Builder buttons',
        ], $report);
    }
}
