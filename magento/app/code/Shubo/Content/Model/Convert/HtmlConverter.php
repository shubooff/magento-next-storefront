<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Convert;

use Dom\Element;
use Dom\HTMLDocument;
use Dom\Node;

/**
 * Turns a page's or block's stored HTML into blocks (spec 04, section 3.6, "Convert to visual"; D-114), without
 * Magento: the directives first, then layout unwrapped, then each leaf as a block in document order. Text becomes
 * RichText (as Puck's rich-text field writes it, `RichTextWriter`), each image an Image block whose file is still to
 * copy (`image` holds the source path under `pub/media/`; `ConvertToVisual` copies it), each table that fits a
 * SpecTable; what cannot be carried over is listed in the report. Every block meets its schema's limits (the
 * storefront's `blocks/*\/schema.ts`), or is left out and listed.
 *
 * HTML is parsed as a browser parses it (PHP's HTML5 parser).
 */
final class HtmlConverter
{
    public const RICH_TEXT_MAX = 50_000;
    public const ALT_MAX = 300;
    public const CAPTION_MAX = 300;
    public const TABLE_COLUMNS_MAX = 8;
    public const TABLE_ROWS_MAX = 60;
    public const TABLE_LABEL_MAX = 100;
    public const TABLE_CELL_MAX = 200;
    public const TABLE_CAPTION_MAX = 300;
    public const LINK_MAX = 2048;

    /** The storefront's `LINK_URL` (`blocks/fields/schema.ts`): a site path, an http(s), mailto or tel URL, or `#anchor`. */
    private const LINK_URL =
        '/^(?:(?:\/(?![\/\\\\])|[hH][tT][tT][pP][sS]?:\/\/[^\s\/?#]+|[mM][aA][iI][lL][tT][oO]:|[tT][eE][lL]:)[^\s\p{Cc}]*|#[\p{Ll}\p{Lo}\p{Lm}\p{N}]+(?:-[\p{Ll}\p{Lo}\p{Lm}\p{N}]+)*)$/u';

    /** Elements that only lay out what they hold: unwrapped, their contents converted in order. */
    private const WRAPPERS = [
        'div', 'section', 'article', 'main', 'header', 'footer', 'aside', 'nav', 'center', 'address', 'details',
        'summary', 'hgroup', 'body', 'dl', 'dd', 'dt', 'fieldset', 'legend', 'picture',
    ];

    /** Page Builder's layout containers: unwrapped; the layout they gave is listed once. */
    private const PB_LAYOUT = [
        'row' => null,
        'column-group' => 'The column layout',
        'column-line' => 'The column layout',
        'column' => null,
        'tabs' => 'The tabs',
        'tab-item' => 'The tabs',
        'text' => null,
        'heading' => null,
        'image' => null,
        'divider' => null,
    ];

    /** Page Builder's content types no block carries over: listed, left out. */
    private const PB_LISTED = [
        'products' => 'A Page Builder product list',
        'slider' => 'A Page Builder slider',
        'slide' => 'A Page Builder slide',
        'banner' => 'A Page Builder banner',
        'buttons' => 'Page Builder buttons',
        'button-item' => 'A Page Builder button',
        'video' => 'A Page Builder video',
        'map' => 'A Page Builder map',
        'block' => 'A Page Builder block',
        'dynamic_block' => 'A Page Builder dynamic block',
        'html' => 'A Page Builder HTML code element',
    ];

    /** Elements no block carries over: listed, left out with their content. */
    private const LISTED = [
        'iframe' => 'An embedded frame (iframe)',
        'script' => 'A script',
        'form' => 'A form',
        'object' => 'An embedded object',
        'embed' => 'An embedded object',
        'video' => 'A video',
        'audio' => 'An audio player',
        'canvas' => 'A canvas',
        'svg' => 'An SVG drawing',
        'math' => 'A formula (MathML)',
        'input' => 'A form field',
        'button' => 'A button',
        'select' => 'A form field',
        'textarea' => 'A form field',
        'map' => 'An image map',
    ];

    /** Dropped without a word: the shop never showed them (Page Builder writes a `style` element into every page). */
    private const SILENT = ['style', 'noscript', 'template', 'title', 'meta', 'link', 'head', 'base', 'source', 'track', 'xmp', 'option', 'col', 'colgroup'];

    private const MARKS = [
        'strong' => 'bold', 'b' => 'bold',
        'em' => 'italic', 'i' => 'italic', 'cite' => 'italic', 'dfn' => 'italic', 'var' => 'italic',
        's' => 'strike', 'strike' => 'strike', 'del' => 'strike',
        'u' => 'underline', 'ins' => 'underline',
        'code' => 'code', 'kbd' => 'code', 'samp' => 'code', 'tt' => 'code',
    ];

    private const TEXT_BLOCKS = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

    private Report $report;

    /** @var array<string, bool> layout already listed */
    private array $lostLayout = [];

    /**
     * The marks of inline elements that hold blocks (`<a><div><h3>…</h3></div></a>`, `<font><p>…</p></font>`): those
     * are walked as wrappers, and their marks apply to the text inside.
     *
     * @var array<string, mixed>
     */
    private array $context = [];

    /** Folders under `pub/media/` that Magento serves publicly and Convert may copy from; others are protected. */
    public const PUBLIC_MEDIA = ['wysiwyg', 'catalog'];

    /**
     * @param string $mediaBase the media URL `{{media}}` resolves to, ending in `/media/`
     * @param string[] $mediaBases every media URL of the shop (secure and not, per store view), ending in `/media/`
     * @param string[] $siteHosts the storefront's hosts (`host[:port]`), whose absolute links become site paths
     * @param \Closure(string): string $newId the block ID for a block type
     */
    public function __construct(
        private readonly string $mediaBase,
        private readonly array $mediaBases,
        private readonly array $siteHosts,
        private readonly \Closure $newId
    ) {
    }

    public function convert(string $html): Conversion
    {
        $this->report = new Report();
        $this->lostLayout = [];
        $this->context = [];
        $html = Directives::resolve($html, $this->mediaBase, $this->report);
        $document = HTMLDocument::createFromString(
            '<!DOCTYPE html><html><head></head><body>' . $html . '</body></html>',
            LIBXML_NOERROR,
            'UTF-8'
        );
        $nodes = [];
        $this->flow($document->body, $nodes);
        return new Conversion($this->blocks($nodes), $this->report);
    }

    // ---- Walking the DOM into rich-text nodes and leaves --------------------------------------------------------

    /**
     * Block context: each child becomes nodes; loose inline content becomes a paragraph.
     *
     * @param array<int, array<string, mixed>> $out
     */
    private function flow(Node $parent, array &$out): void
    {
        $loose = [];
        foreach ($parent->childNodes as $child) {
            if (!$child instanceof Element) {
                if ($child->nodeType === XML_TEXT_NODE || $child->nodeType === XML_CDATA_SECTION_NODE) {
                    $loose[] = ['text' => $child->textContent, 'marks' => $this->context];
                }
                continue;
            }
            if ($this->isInline($child) && !$this->holdsBlock($child)) {
                $this->inline($child, $this->context, $loose);
                continue;
            }
            if ($this->isInline($child) && !in_array($child->localName, ['img', 'br'], true)) {
                // An inline element around blocks: a wrapper whose marks apply to the text inside.
                $this->flush($loose, $out);
                $outer = $this->context;
                $this->context = $this->marksOf($child, $outer);
                $this->flow($child, $out);
                $this->context = $outer;
                continue;
            }
            $this->flush($loose, $out);
            $this->block($child, $out);
        }
        $this->flush($loose, $out);
    }

    /**
     * @param array<int, array<string, mixed>> $loose
     * @param array<int, array<string, mixed>> $out
     */
    private function flush(array &$loose, array &$out): void
    {
        if ($loose !== []) {
            $out[] = ['type' => 'text', 'tag' => 'p', 'inline' => $loose];
            $loose = [];
        }
    }

    private function isInline(Element $element): bool
    {
        $name = $element->localName;
        if ($element->hasAttribute('data-content-type')) {
            return false;
        }
        return isset(self::MARKS[$name]) || in_array($name, ['a', 'span', 'br', 'img', 'font', 'small', 'big', 'sub', 'sup', 'mark', 'abbr', 'q', 'time', 'label', 'bdi', 'bdo', 'wbr', 'data', 'nobr'], true)
            || !$this->isKnownBlock($name);
    }

    /** Whether an element holds a block (a paragraph, a list, a table, a Page Builder element …). */
    private function holdsBlock(Element $element): bool
    {
        foreach ($element->getElementsByTagName('*') as $inside) {
            $name = $inside->localName;
            if ($inside->hasAttribute('data-content-type')
                || ($this->isKnownBlock($name) && !isset(self::LISTED[$name]) && !in_array($name, self::SILENT, true))) {
                return true;
            }
        }
        return false;
    }

    /**
     * The marks an inline element adds to those around it.
     *
     * @param array<string, mixed> $marks
     * @return array<string, mixed>
     */
    private function marksOf(Element $element, array $marks): array
    {
        $name = $element->localName;
        if ($name === 'a') {
            $href = $this->href((string) $element->getAttribute('href'));
            if ($href !== null) {
                $marks['link'] = ['href' => $href, 'target' => $element->getAttribute('target') === '_blank' ? '_blank' : ''];
            }
        } elseif (isset(self::MARKS[$name])) {
            $marks[self::MARKS[$name]] = true;
        }
        return $marks;
    }

    private function isKnownBlock(string $name): bool
    {
        return in_array($name, self::WRAPPERS, true) || in_array($name, self::TEXT_BLOCKS, true)
            || in_array($name, ['ul', 'ol', 'li', 'blockquote', 'pre', 'hr', 'table', 'figure', 'figcaption', 'caption', 'tbody', 'thead', 'tfoot', 'tr', 'td', 'th'], true)
            || isset(self::LISTED[$name]) || in_array($name, self::SILENT, true);
    }

    /** @param array<int, array<string, mixed>> $out */
    private function block(Element $element, array &$out): void
    {
        $name = $element->localName;
        $contentType = $element->getAttribute('data-content-type');
        if ($contentType !== null) {
            if (isset(self::PB_LISTED[$contentType])) {
                $this->report->add(self::PB_LISTED[$contentType]);
                return;
            }
            if ($contentType === 'tabs') {
                $this->tabs($element, $out);
                return;
            }
            if (array_key_exists($contentType, self::PB_LAYOUT)) {
                // Columns side by side are a layout; one column alone is none.
                if (!in_array($contentType, ['column-group', 'column-line'], true) || $this->columns($element) > 1) {
                    $this->lose(self::PB_LAYOUT[$contentType]);
                }
            } elseif (!in_array($name, self::TEXT_BLOCKS, true) && $name !== 'figure') {
                $this->report->add(sprintf('A Page Builder "%s" element', $contentType));
                return;
            }
        }
        if (in_array($name, self::SILENT, true)) {
            return;
        }
        if (isset(self::LISTED[$name])) {
            $this->report->add(self::LISTED[$name]);
            return;
        }
        if (in_array($name, self::TEXT_BLOCKS, true)) {
            $inline = [];
            foreach ($element->childNodes as $child) {
                $this->inline($child, $this->context, $inline);
            }
            $out[] = ['type' => 'text', 'tag' => $name, 'inline' => $inline];
            return;
        }
        switch ($name) {
            case 'ul':
            case 'ol':
                $out[] = $this->listNode($element);
                return;
            case 'li':
                // A list item outside a list: a bullet list of one.
                $out[] = ['type' => 'list', 'tag' => 'ul', 'start' => 1, 'items' => [$this->listItem($element)]];
                return;
            case 'blockquote':
                $children = [];
                $this->flow($element, $children);
                if ($children !== []) {
                    $out[] = ['type' => 'quote', 'children' => $children];
                }
                return;
            case 'pre':
                $out[] = ['type' => 'pre', 'text' => rtrim($element->textContent, "\n")];
                return;
            case 'hr':
                $out[] = ['type' => 'hr'];
                return;
            case 'table':
                $leaf = $this->table($element);
                if ($leaf !== null) {
                    $out[] = ['type' => 'leaf', 'block' => $leaf];
                }
                return;
            case 'figure':
                $this->figure($element, $out);
                return;
            case 'figcaption':
            case 'caption':
                $this->flow($element, $out);
                return;
            case 'tr':
            case 'td':
            case 'th':
            case 'tbody':
            case 'thead':
            case 'tfoot':
                // Table parts outside a table (the parser keeps none): their text as paragraphs.
                $this->flow($element, $out);
                return;
        }
        // A wrapper: its contents in order.
        $this->flow($element, $out);
    }

    /** @param array<int, array<string, mixed>> $out */
    private function tabs(Element $tabs, array &$out): void
    {
        $this->lose('The tabs');
        foreach ($tabs->getElementsByTagName('*') as $item) {
            if ($item->getAttribute('data-content-type') !== 'tab-item' || $this->tabsOf($item) !== $tabs) {
                continue; // a nested tabs element's items are its own
            }
            $name = Text::plain((string) $item->getAttribute('data-tab-name'));
            if ($name !== '') {
                $out[] = ['type' => 'text', 'tag' => 'h3', 'inline' => [['text' => $name, 'marks' => []]]];
            }
            $this->flow($item, $out);
        }
    }

    /** The tabs element a tab item belongs to: its nearest tabs ancestor. */
    private function tabsOf(Element $item): ?Element
    {
        for ($parent = $item->parentElement; $parent !== null; $parent = $parent->parentElement) {
            if ($parent->getAttribute('data-content-type') === 'tabs') {
                return $parent;
            }
        }
        return null;
    }

    /** The Page Builder columns side by side in a column group or line. */
    private function columns(Element $container): int
    {
        $count = 0;
        foreach ($container->children as $child) {
            $type = $child->getAttribute('data-content-type');
            if ($type === 'column') {
                $count++;
            } elseif ($type === 'column-line') {
                $count = max($count, $this->columns($child));
            }
        }
        return $count;
    }

    private function lose(?string $layout): void
    {
        if ($layout !== null && !isset($this->lostLayout[$layout])) {
            $this->lostLayout[$layout] = true;
            $this->report->add($layout);
        }
    }

    /** @return array<string, mixed> */
    private function listNode(Element $list): array
    {
        $items = [];
        foreach ($list->childNodes as $child) {
            if ($child instanceof Element && $child->localName === 'li') {
                $items[] = $this->listItem($child);
            } elseif ($child instanceof Element && in_array($child->localName, ['ul', 'ol'], true) && $items !== []) {
                // A list directly inside a list belongs to the item before it.
                $items[array_key_last($items)][] = $this->listNode($child);
            } elseif ($child instanceof Element || (($child->nodeType === XML_TEXT_NODE || $child->nodeType === XML_CDATA_SECTION_NODE) && trim($child->textContent) !== '')) {
                // Anything else in a list (loose text, a stray element): an item when it has content; a comment, a
                // dropped element or white space makes none.
                $children = [];
                $this->flow($this->wrap($child), $children);
                if (!$this->isEmptyItem($children)) {
                    $items[] = $this->startWithParagraph($children);
                }
            }
        }
        $start = 1;
        if ($list->localName === 'ol' && $list->hasAttribute('start') && preg_match('/^\s*-?\d+\s*$/', (string) $list->getAttribute('start')) === 1) {
            $start = (int) $list->getAttribute('start');
        }
        return ['type' => 'list', 'tag' => $list->localName, 'start' => $start, 'items' => $items === [] ? [[self::emptyParagraph()]] : $items];
    }

    /** A node on its own, for walking it in block context. */
    private function wrap(Node $node): Node
    {
        $holder = $node->ownerDocument->createElement('div');
        $holder->appendChild($node->cloneNode(true));
        return $holder;
    }

    /** @return array<int, array<string, mixed>> */
    private function listItem(Element $item): array
    {
        $children = [];
        $this->flow($item, $children);
        return $this->startWithParagraph($children);
    }

    /**
     * A list item starts with a paragraph in Puck's rich-text field.
     *
     * @param array<int, array<string, mixed>> $children
     * @return array<int, array<string, mixed>>
     */
    private function startWithParagraph(array $children): array
    {
        $first = $children[0] ?? null;
        if ($first === null || $first['type'] !== 'text' || $first['tag'] !== 'p') {
            array_unshift($children, self::emptyParagraph());
        }
        return $children;
    }

    /** @return array<string, mixed> */
    private static function emptyParagraph(): array
    {
        return ['type' => 'text', 'tag' => 'p', 'inline' => [], 'keep' => true];
    }

    /**
     * Inline context: text with its marks; an image is a leaf that splits the run there.
     *
     * @param array<string, mixed> $marks
     * @param array<int, array<string, mixed>> $out
     */
    private function inline(Node $node, array $marks, array &$out): void
    {
        if (!$node instanceof Element) {
            if ($node->nodeType === XML_TEXT_NODE || $node->nodeType === XML_CDATA_SECTION_NODE) {
                if (isset($marks['code'], $marks['link']) && trim($node->textContent) !== '') {
                    // Puck's rich-text field keeps no link on code text (its code mark excludes every other mark).
                    $this->report->add(sprintf(
                        'The link of code text "%s" (%s)',
                        self::shorten(Text::plain($node->textContent)),
                        self::shorten($marks['link']['href'])
                    ));
                }
                $out[] = ['text' => $node->textContent, 'marks' => $marks];
            }
            return;
        }
        $name = $node->localName;
        if (in_array($name, self::SILENT, true)) {
            return;
        }
        if (isset(self::LISTED[$name])) {
            $this->report->add(self::LISTED[$name]);
            return;
        }
        $contentType = $node->getAttribute('data-content-type');
        if ($contentType !== null && isset(self::PB_LISTED[$contentType])) {
            $this->report->add(self::PB_LISTED[$contentType]);
            return;
        }
        if ($name === 'br') {
            $out[] = ['br' => true, 'marks' => $marks];
            return;
        }
        if ($name === 'img') {
            if ($node->getAttribute('data-element') === 'mobile_image') {
                return; // Page Builder's phone copy of the image beside it
            }
            $leaf = $this->image($node, $marks['link'] ?? null, '');
            if ($leaf !== null) {
                $out[] = ['leaf' => $leaf];
            }
            return;
        }
        if ($name === 'table') {
            // A table inside text (in a heading, a link): lifted out like an image.
            $leaf = $this->table($node);
            if ($leaf !== null) {
                $out[] = ['leaf' => $leaf];
            }
            return;
        }
        $block = $this->isKnownBlock($name) || $contentType !== null;
        if ($block) {
            // A block inside text: its content stays in this text block, on a line of its own.
            $out[] = ['break' => true];
        }
        $marks = $this->marksOf($node, $marks);
        foreach ($node->childNodes as $child) {
            $this->inline($child, $marks, $out);
        }
        if ($block) {
            $out[] = ['break' => true];
        }
    }

    /** A link's address as the sanitiser keeps it (http, https, mailto, tel or relative), else null. */
    private function href(string $href): ?string
    {
        $href = trim($href);
        if ($href === '' || str_starts_with($href, '//')) {
            return null;
        }
        if (preg_match('/^([a-z][a-z0-9+.-]*):/i', $href, $scheme) === 1
            && !in_array(strtolower($scheme[1]), ['http', 'https', 'mailto', 'tel'], true)) {
            return null;
        }
        return $href;
    }

    /**
     * A figure: its image (the first one, not Page Builder's phone copy) as an Image block with the caption, then the
     * rest of the figure (other images, other content) converted in order. A caption that does not fit the block, or
     * whose image cannot be carried over, becomes a paragraph.
     *
     * @param array<int, array<string, mixed>> $out
     */
    private function figure(Element $figure, array &$out): void
    {
        $image = null;
        $caption = null;
        foreach ($figure->getElementsByTagName('img') as $img) {
            if ($img->getAttribute('data-element') !== 'mobile_image') {
                $image = $img;
                break;
            }
        }
        foreach ($figure->getElementsByTagName('figcaption') as $element) {
            $caption = $element;
            break;
        }
        if ($image === null) {
            $this->flow($figure, $out);
            return;
        }
        $link = $this->context['link'] ?? null;
        for ($parent = $image->parentElement; $parent !== null && $parent !== $figure; $parent = $parent->parentElement) {
            if ($parent->localName === 'a') {
                $href = $this->href((string) $parent->getAttribute('href'));
                $link = $href === null ? null : ['href' => $href, 'target' => ''];
                break;
            }
        }
        $text = $caption === null ? '' : Text::plain($caption->textContent);
        $fits = Text::length($text) <= self::CAPTION_MAX;
        $leaf = $this->image($image, $link, $fits ? $text : '');
        if ($leaf !== null) {
            $out[] = ['type' => 'leaf', 'block' => $leaf];
        }
        if ($caption !== null && $text !== '' && (!$fits || $leaf === null)) {
            $inline = [];
            foreach ($caption->childNodes as $child) {
                $this->inline($child, $this->context, $inline);
            }
            $out[] = ['type' => 'text', 'tag' => 'p', 'inline' => $inline];
        }
        // The rest of the figure, without the image and caption taken above.
        $image->setAttribute('data-shubo-taken', '');
        $caption?->setAttribute('data-shubo-taken', '');
        $rest = $figure->cloneNode(true);
        $image->removeAttribute('data-shubo-taken');
        $caption?->removeAttribute('data-shubo-taken');
        foreach (iterator_to_array($rest->querySelectorAll('[data-shubo-taken]')) as $taken) {
            $taken->remove();
        }
        $this->flow($rest, $out);
    }

    /**
     * An Image block for an image under `pub/media/`; its file is copied later. Null (and listed) for an image off
     * the media host.
     *
     * @param array{href: string, target: string}|null $link
     * @return array<string, mixed>|null
     */
    private function image(Element $img, ?array $link, string $caption): ?array
    {
        $src = trim((string) $img->getAttribute('src'));
        $path = $this->mediaPath($src);
        if ($path === null) {
            $this->report->add($src === '' ? 'An image without an address' : sprintf('An image not on the media host (%s)', self::shorten($src)));
            return null;
        }
        if (!self::isPublicMedia($path)) {
            // Magento keeps customer uploads, downloadable products and imports under pub/media/ too, unserved.
            $this->report->add(sprintf('An image outside the public media folders (%s)', self::shorten($src)));
            return null;
        }
        $alt = Text::plain((string) $img->getAttribute('alt'));
        if (Text::length($alt) > self::ALT_MAX) {
            $this->report->add(sprintf('The text alternative of %s, cut to %d characters', basename($path), self::ALT_MAX));
            $alt = Text::cut($alt, self::ALT_MAX);
        }
        $url = $link === null ? null : $this->linkUrl($link['href']);
        if ($link !== null && $url === null) {
            $this->report->add(sprintf('The link of image %s (%s)', basename($path), self::shorten($link['href'])));
        }
        return [
            'type' => 'Image',
            'source' => $path,
            'props' => [
                'image' => ['alt' => $alt],
                'caption' => $caption,
                'link' => $url === null ? null : ['kind' => 'url', 'url' => $url],
            ],
        ];
    }

    /** The path under `pub/media/` of an image URL on the media host, or null. */
    public function mediaPath(string $src): ?string
    {
        if ($src === '' || preg_match('/%(2f|5c|2e|25|00)/i', $src) === 1) {
            return null;
        }
        $mediaOrigin = (string) preg_replace('#^(https?://[^/]+)/.*$#i', '$1', $this->mediaBase);
        if (str_starts_with($src, '/') && !str_starts_with($src, '//')) {
            $src = $mediaOrigin . $src;
        } elseif (preg_match('#^https?://#i', $src) !== 1) {
            if (preg_match('/^[a-z][a-z0-9+.-]*:|^\/\//i', $src) === 1) {
                return null;
            }
            $src = $mediaOrigin . '/' . $src;
        }
        $src = self::bare((string) preg_replace('/[?#].*$/', '', $src));
        foreach ($this->mediaBases as $base) {
            $base = self::bare($base);
            if ($src === null || $base === null || !str_starts_with($src, $base)) {
                continue;
            }
            $path = rawurldecode(substr($src, strlen($base)));
            $segments = explode('/', $path);
            if ($path === '' || in_array('..', $segments, true) || in_array('.', $segments, true) || str_contains($path, "\0")) {
                return null;
            }
            return $path;
        }
        return null;
    }

    /** Whether a path under `pub/media/` is in a folder Magento serves publicly (`PUBLIC_MEDIA`), with no dot segment. */
    public static function isPublicMedia(string $path): bool
    {
        $segments = explode('/', $path);
        foreach ($segments as $segment) {
            if ($segment === '' || str_starts_with($segment, '.')) {
                return false;
            }
        }
        return count($segments) > 1 && in_array($segments[0], self::PUBLIC_MEDIA, true);
    }

    /** `host[:port]/path` of an http(s) URL, the host lower-cased, or null. */
    private static function bare(string $url): ?string
    {
        return preg_match('#^https?://([^/?\#]+)(/[^?\#]*)?#i', $url, $match) === 1
            ? strtolower($match[1]) . (($match[2] ?? '') === '' ? '/' : $match[2])
            : null;
    }

    /** An Image block's link address (`LINK_URL`): a link to the storefront becomes a site path. */
    private function linkUrl(string $href): ?string
    {
        if (preg_match('#^https?://([^/?\#]+)(.*)$#i', $href, $match) === 1 && in_array(strtolower($match[1]), $this->siteHosts, true)) {
            $href = $match[2] === '' ? '/' : $match[2];
            if (!str_starts_with($href, '/')) {
                $href = '/' . $href;
            }
        } elseif (preg_match('/^[a-z][a-z0-9+.-]*:/i', $href) !== 1 && !str_starts_with($href, '/') && !str_starts_with($href, '#')) {
            $href = '/' . $href;
        }
        return Text::length($href) <= self::LINK_MAX && preg_match(self::LINK_URL, $href) === 1 ? $href : null;
    }

    private static function shorten(string $text): string
    {
        return Text::length($text) > 80 ? Text::cut($text, 79) . '…' : $text;
    }

    /**
     * A SpecTable when the table fits its schema (spec 04, section 4.4), else null and listed.
     *
     * @return array<string, mixed>|null
     */
    private function table(Element $table): ?array
    {
        $rows = [];
        $headerRow = null;
        foreach ($table->childNodes as $part) {
            if (!$part instanceof Element) {
                continue;
            }
            $partRows = $part->localName === 'tr' ? [$part] : (in_array($part->localName, ['thead', 'tbody', 'tfoot'], true)
                ? array_filter(iterator_to_array($part->childNodes), static fn ($n) => $n instanceof Element && $n->localName === 'tr')
                : []);
            foreach ($partRows as $row) {
                $cells = array_values(array_filter(
                    iterator_to_array($row->childNodes),
                    static fn ($n) => $n instanceof Element && in_array($n->localName, ['td', 'th'], true)
                ));
                $allHeadings = $cells !== [] && array_reduce($cells, static fn (bool $all, Element $c) => $all && $c->localName === 'th', true);
                if ($rows === [] && $headerRow === null && ($allHeadings || $part->localName === 'thead')) {
                    $headerRow = $cells;
                    continue;
                }
                $rows[] = $cells;
            }
        }
        $caption = '';
        foreach ($table->childNodes as $part) {
            if ($part instanceof Element && $part->localName === 'caption') {
                $caption = Text::plain($part->textContent);
            }
        }
        $refuse = function (string $why): null {
            $this->report->add('A table that does not fit a spec table: ' . $why);
            return null;
        };
        if ($table->getElementsByTagName('table')->length > 0) {
            return $refuse('it holds another table');
        }
        if ($headerRow === null) {
            if ($rows === []) {
                $this->report->add('An empty table');
                return null;
            }
            $headerRow = array_shift($rows);
            $this->report->add('A table without a heading row: its first row became the column headings');
        }
        foreach ([$headerRow, ...$rows] as $cells) {
            foreach ($cells as $cell) {
                if ((int) ($cell->getAttribute('colspan') ?? 1) > 1 || (int) ($cell->getAttribute('rowspan') ?? 1) > 1) {
                    return $refuse('it has merged cells');
                }
            }
        }
        if ($headerRow === [] || count($headerRow) > self::TABLE_COLUMNS_MAX) {
            return $refuse(sprintf('it needs 1 to %d columns', self::TABLE_COLUMNS_MAX));
        }
        if (count($rows) > self::TABLE_ROWS_MAX) {
            return $refuse(sprintf('it has more than %d rows', self::TABLE_ROWS_MAX));
        }
        $columns = [];
        foreach ($headerRow as $cell) {
            $label = $this->cellText($cell);
            if (Text::length($label) > self::TABLE_LABEL_MAX) {
                return $refuse(sprintf('a column heading is longer than %d characters', self::TABLE_LABEL_MAX));
            }
            $columns[] = ['label' => $label];
        }
        $out = [];
        foreach ($rows as $cells) {
            if (count($cells) > count($columns)) {
                return $refuse('a row has more cells than the table has columns');
            }
            $values = [];
            foreach ($cells as $cell) {
                $value = $this->cellText($cell);
                if (Text::length($value) > self::TABLE_CELL_MAX) {
                    return $refuse(sprintf('a cell is longer than %d characters', self::TABLE_CELL_MAX));
                }
                $values[] = ['value' => $value];
            }
            $out[] = ['cells' => $values];
        }
        if (Text::length($caption) > self::TABLE_CAPTION_MAX) {
            $this->report->add(sprintf('A table caption, cut to %d characters', self::TABLE_CAPTION_MAX));
            $caption = Text::cut($caption, self::TABLE_CAPTION_MAX);
        }
        return ['type' => 'SpecTable', 'props' => ['heading' => '', 'caption' => $caption, 'columns' => $columns, 'rows' => $out]];
    }

    /** A cell's text; a link, list or image in it is listed (its text is kept). */
    private function cellText(Element $cell): string
    {
        foreach (['a' => 'A link in a table cell', 'ul' => 'A list in a table cell', 'ol' => 'A list in a table cell', 'img' => 'An image in a table cell'] as $tag => $what) {
            if ($cell->getElementsByTagName($tag)->length > 0) {
                $this->report->add($what);
            }
        }
        $text = '';
        $walk = function (Node $node) use (&$walk, &$text): void {
            foreach ($node->childNodes as $child) {
                if ($child instanceof Element) {
                    if (in_array($child->localName, ['br', 'p', 'div', 'li'], true)) {
                        $text .= ' ';
                    }
                    if (!in_array($child->localName, self::SILENT, true) && !isset(self::LISTED[$child->localName])) {
                        $walk($child);
                    }
                } elseif ($child->nodeType === XML_TEXT_NODE) {
                    $text .= $child->textContent;
                }
            }
        };
        $walk($cell);
        return Text::plain($text);
    }

    // ---- Nodes to blocks ----------------------------------------------------------------------------------------

    /**
     * Lifts the leaves (images, tables) out of the rich-text nodes, in order, and groups the rest into RichText
     * blocks of at most 50,000 characters.
     *
     * @param array<int, array<string, mixed>> $nodes
     * @return array<int, array<string, mixed>> blocks as `['type' => …, 'props' => […], 'source' => …]`
     */
    private function blocks(array $nodes): array
    {
        $segments = [];
        foreach ($nodes as $node) {
            array_push($segments, ...$this->lift($node));
        }
        $blocks = [];
        $run = '';
        $endRun = function () use (&$run, &$blocks): void {
            if ($run !== '') {
                $blocks[] = ['type' => 'RichText', 'props' => ['body' => $run]];
                $run = '';
            }
        };
        foreach ($segments as $segment) {
            if ($segment['kind'] === 'leaf') {
                $endRun();
                $blocks[] = $segment['block'];
                continue;
            }
            $html = RichTextWriter::node($segment['node']);
            if (Text::length($html) > self::RICH_TEXT_MAX) {
                $this->report->add(sprintf('A text section longer than %s characters', number_format(self::RICH_TEXT_MAX)));
                continue;
            }
            if (Text::length($run) + Text::length($html) > self::RICH_TEXT_MAX) {
                $endRun();
            }
            $run .= $html;
        }
        $endRun();
        foreach ($blocks as &$block) {
            $block['props'] = ['id' => ($this->newId)($block['type'])] + $block['props'];
        }
        unset($block);
        return $blocks;
    }

    /**
     * A node split at its leaves: `['kind' => 'node', 'node' => …]` parts around `['kind' => 'leaf', 'block' => …]`.
     * Empty parts are dropped; a split list keeps its numbering.
     *
     * @param array<string, mixed> $node
     * @return array<int, array<string, mixed>>
     */
    private function lift(array $node): array
    {
        switch ($node['type']) {
            case 'leaf':
                return [['kind' => 'leaf', 'block' => $node['block']]];
            case 'text':
                $parts = [];
                $inline = [];
                foreach ($node['inline'] as $item) {
                    if (isset($item['leaf'])) {
                        $parts[] = $inline;
                        $parts[] = $item['leaf'];
                        $inline = [];
                    } else {
                        $inline[] = $item;
                    }
                }
                $parts[] = $inline;
                $out = [];
                foreach ($parts as $part) {
                    if (isset($part['type'])) {
                        $out[] = ['kind' => 'leaf', 'block' => $part];
                        continue;
                    }
                    $trimmed = self::normalise($part);
                    if ($trimmed !== [] || (($node['keep'] ?? false) && count($parts) === 1)) {
                        $out[] = ['kind' => 'node', 'node' => ['type' => 'text', 'tag' => $node['tag'], 'inline' => $trimmed]];
                    }
                }
                return $out;
            case 'quote':
                $out = [];
                $children = [];
                foreach ($node['children'] as $child) {
                    foreach ($this->lift($child) as $segment) {
                        if ($segment['kind'] === 'leaf') {
                            if ($children !== []) {
                                $out[] = ['kind' => 'node', 'node' => ['type' => 'quote', 'children' => $children]];
                                $children = [];
                            }
                            $out[] = $segment;
                        } else {
                            $children[] = $segment['node'];
                        }
                    }
                }
                if ($children !== []) {
                    $out[] = ['kind' => 'node', 'node' => ['type' => 'quote', 'children' => $children]];
                }
                return $out;
            case 'list':
                // A list split by a leaf goes on in a new list that keeps the numbering.
                $out = [];
                $items = [];
                $start = $node['start'];
                $add = function (int $index, array $children) use (&$items, &$start, $node): void {
                    if ($items === []) {
                        $start = $node['start'] + $index;
                    }
                    $items[] = $this->startWithParagraph($children);
                };
                foreach ($node['items'] as $index => $item) {
                    $children = [];
                    foreach ($item as $child) {
                        foreach ($this->lift($child) as $segment) {
                            if ($segment['kind'] === 'leaf') {
                                if ($children !== []) {
                                    $add($index, $children);
                                    $children = [];
                                }
                                if ($items !== []) {
                                    $out[] = ['kind' => 'node', 'node' => ['type' => 'list', 'tag' => $node['tag'], 'start' => $start, 'items' => $items]];
                                    $items = [];
                                }
                                $out[] = $segment;
                            } else {
                                $children[] = $segment['node'];
                            }
                        }
                    }
                    if ($children !== []) {
                        $add($index, $children);
                    } elseif ($this->isEmptyItem($item)) {
                        $add($index, [self::emptyParagraph()]);
                    }
                }
                if ($items !== []) {
                    $out[] = ['kind' => 'node', 'node' => ['type' => 'list', 'tag' => $node['tag'], 'start' => $start, 'items' => $items]];
                }
                return $out;
            default:
                return [['kind' => 'node', 'node' => $node]];
        }
    }

    /** @param array<int, array<string, mixed>> $item */
    private function isEmptyItem(array $item): bool
    {
        foreach ($item as $child) {
            if ($child['type'] !== 'text' || self::normalise($child['inline']) !== []) {
                return false;
            }
        }
        return true;
    }

    /**
     * A block's edges inside text (`break`) as line breaks, only between text and once.
     *
     * @param array<int, array<string, mixed>> $inline
     * @return array<int, array<string, mixed>>
     */
    private static function breaks(array $inline): array
    {
        $out = [];
        $pending = false;
        foreach ($inline as $item) {
            if (isset($item['break'])) {
                $pending = $out !== [];
                continue;
            }
            if ($pending && !(isset($item['text']) && trim($item['text'], " \t\n\r\f") === '')) {
                $last = $out[array_key_last($out)];
                if (!isset($last['br'])) {
                    $out[] = ['br' => true, 'marks' => $item['marks']];
                }
                $pending = false;
            }
            $out[] = $item;
        }
        return $out;
    }

    /**
     * White space as a browser shows it: runs collapsed to one space across marks, none at the start or end of the
     * block or beside a line break. No-break spaces stay.
     *
     * @param array<int, array<string, mixed>> $inline
     * @return array<int, array<string, mixed>>
     */
    private static function normalise(array $inline): array
    {
        $out = [];
        $space = true; // at the start, a space is dropped
        $inline = self::breaks($inline);
        foreach ($inline as $item) {
            if (isset($item['br'])) {
                $last = array_key_last($out);
                if ($last !== null && isset($out[$last]['text'])) {
                    $out[$last]['text'] = rtrim($out[$last]['text'], ' ');
                    if ($out[$last]['text'] === '') {
                        array_pop($out);
                    }
                }
                $out[] = $item;
                $space = true;
                continue;
            }
            $text = (string) preg_replace('/[ \t\n\r\f]+/', ' ', $item['text']);
            if ($space) {
                $text = ltrim($text, ' ');
            }
            if ($text === '') {
                continue;
            }
            $space = str_ends_with($text, ' ');
            $out[] = ['text' => $text, 'marks' => $item['marks']];
        }
        $last = array_key_last($out);
        if ($last !== null && isset($out[$last]['text'])) {
            $out[$last]['text'] = rtrim($out[$last]['text'], ' ');
            if ($out[$last]['text'] === '') {
                array_pop($out);
            }
        }
        // A block of nothing but line breaks shows nothing on the shop.
        foreach ($out as $item) {
            if (isset($item['text'])) {
                return $out;
            }
        }
        return [];
    }
}
