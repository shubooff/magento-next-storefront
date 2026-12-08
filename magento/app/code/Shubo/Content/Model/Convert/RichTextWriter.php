<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Convert;

/**
 * Writes rich-text nodes as the HTML that Puck's rich-text field writes (`@puckeditor/core` 0.24's TipTap
 * extensions with `textAlign: false`, the RichText block's field), so a converted body loads into the field and
 * comes back unchanged (spec 04, section 3.6; the storefront's `tests/unit/cms-converted-tree.test.ts` checks it):
 *
 * - blocks `p`, `h1`–`h6`, `ul`, `ol` (with `start` when it is not 1), `li` (always starting with a paragraph),
 *   `blockquote`, `pre` with one `code`, `hr`; no white space between them;
 * - marks nested in TipTap's order, link outermost, then `strong`, `em`, `s`, `u`; `code` excludes every other mark;
 *   a link is `<a target="…" rel="noopener noreferrer nofollow" href="…">`;
 * - text escapes `&`, `<`, `>` and the no-break space, attributes `&`, `"` and the no-break space.
 *
 * A node is an array: `['type' => 'text', 'tag' => 'p'|'h1'…'h6', 'inline' => [...]]`, `['type' => 'list', 'tag' =>
 * 'ul'|'ol', 'start' => int, 'items' => [[node, …], …]]`, `['type' => 'quote', 'children' => [...]]`, `['type' =>
 * 'pre', 'text' => string]` or `['type' => 'hr']`. Inline content is `['text' => string, 'marks' => [...]]` or
 * `['br' => true, 'marks' => [...]]`, marks keyed by name (`link` => `['href' => …, 'target' => …]`, `bold`,
 * `italic`, `strike`, `underline`, `code` => true).
 */
final class RichTextWriter
{
    public const MARK_ORDER = ['link', 'bold', 'italic', 'strike', 'underline'];
    private const MARK_TAGS = ['bold' => 'strong', 'italic' => 'em', 'strike' => 's', 'underline' => 'u', 'code' => 'code'];
    public const LINK_REL = 'noopener noreferrer nofollow';

    /** @param array<int, array<string, mixed>> $nodes */
    public static function html(array $nodes): string
    {
        $html = '';
        foreach ($nodes as $node) {
            $html .= self::node($node);
        }
        return $html;
    }

    /** @param array<string, mixed> $node */
    public static function node(array $node): string
    {
        switch ($node['type']) {
            case 'text':
                return sprintf('<%1$s>%2$s</%1$s>', $node['tag'], self::inline($node['inline']));
            case 'list':
                $open = $node['tag'] === 'ol' && $node['start'] !== 1 ? sprintf('<ol start="%d">', $node['start']) : '<' . $node['tag'] . '>';
                $items = '';
                foreach ($node['items'] as $children) {
                    $items .= '<li>' . self::html($children) . '</li>';
                }
                return $open . $items . '</' . $node['tag'] . '>';
            case 'quote':
                return '<blockquote>' . self::html($node['children']) . '</blockquote>';
            case 'pre':
                return '<pre><code>' . self::text($node['text']) . '</code></pre>';
            case 'hr':
                return '<hr>';
        }
        throw new \InvalidArgumentException('Unknown rich-text node ' . $node['type']);
    }

    /**
     * ProseMirror's mark nesting: marks shared with the run before stay open, the rest close and open.
     *
     * @param array<int, array<string, mixed>> $inline
     */
    private static function inline(array $inline): string
    {
        $html = '';
        $open = [];
        foreach (self::merged($inline) as $item) {
            $marks = self::ordered($item['marks']);
            $keep = 0;
            while ($keep < count($open) && $keep < count($marks) && $open[$keep] === $marks[$keep]) {
                $keep++;
            }
            for ($i = count($open) - 1; $i >= $keep; $i--) {
                $html .= self::close($open[$i]);
            }
            $open = array_slice($open, 0, $keep);
            for ($i = $keep; $i < count($marks); $i++) {
                $html .= self::openMark($marks[$i]);
                $open[] = $marks[$i];
            }
            $html .= isset($item['br']) ? '<br>' : self::text($item['text']);
        }
        for ($i = count($open) - 1; $i >= 0; $i--) {
            $html .= self::close($open[$i]);
        }
        return $html;
    }

    /**
     * Adjacent text with the same marks as one run, as ProseMirror keeps it.
     *
     * @param array<int, array<string, mixed>> $inline
     * @return array<int, array<string, mixed>>
     */
    private static function merged(array $inline): array
    {
        $out = [];
        foreach ($inline as $item) {
            $last = array_key_last($out);
            if ($last !== null && isset($item['text'], $out[$last]['text'])
                && self::ordered($out[$last]['marks']) === self::ordered($item['marks'])) {
                $out[$last]['text'] .= $item['text'];
                continue;
            }
            $out[] = $item;
        }
        return $out;
    }

    /**
     * The marks in TipTap's order, each as `[name, attributes]`; `code` excludes every other mark.
     *
     * @param array<string, mixed> $marks
     * @return array<int, array{0: string, 1: mixed}>
     */
    public static function ordered(array $marks): array
    {
        if (isset($marks['code'])) {
            return [['code', true]];
        }
        $ordered = [];
        foreach (self::MARK_ORDER as $name) {
            if (isset($marks[$name])) {
                $ordered[] = [$name, $marks[$name]];
            }
        }
        return $ordered;
    }

    /** @param array{0: string, 1: mixed} $mark */
    private static function openMark(array $mark): string
    {
        if ($mark[0] === 'link') {
            return sprintf(
                '<a target="%s" rel="%s" href="%s">',
                self::attribute($mark[1]['target']),
                self::LINK_REL,
                self::attribute($mark[1]['href'])
            );
        }
        return '<' . self::MARK_TAGS[$mark[0]] . '>';
    }

    /** @param array{0: string, 1: mixed} $mark */
    private static function close(array $mark): string
    {
        return $mark[0] === 'link' ? '</a>' : '</' . self::MARK_TAGS[$mark[0]] . '>';
    }

    public static function text(string $text): string
    {
        return str_replace(['&', '<', '>', "\u{00A0}"], ['&amp;', '&lt;', '&gt;', '&nbsp;'], $text);
    }

    private static function attribute(string $value): string
    {
        return str_replace(['&', '"', "\u{00A0}"], ['&amp;', '&quot;', '&nbsp;'], $value);
    }
}
