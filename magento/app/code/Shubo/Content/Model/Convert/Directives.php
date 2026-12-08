<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Convert;

/**
 * Magento's template directives in stored HTML, resolved as the storefront's sanitiser resolves them (spec 04,
 * section 9; `storefront/lib/html/sanitize.ts`), so Convert to visual starts from what the shop showed:
 * `{{media url="…"}}` becomes the media URL, `{{store url="…"}}` and `{{store direct_url="…"}}` a site-relative
 * path, `{{trans "…"}}` its text, and every other directive Magento knows is removed and listed. Other `{{…}}`
 * text stays, as Magento leaves it; a directive never spans markup.
 */
final class Directives
{
    private const DIRECTIVE =
        '/\{\{(\/?)(media|store|widget|block|var|trans|config|customvar|if|else|depend|for|layout|template|view|css|inlinecss|protocol|htmlescape|skin)\b([^<>]*?)\}\}/i';
    private const PARAM = '/([a-z_]+)\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\']+))/i';
    private const TRANS_TEXT = '/^\s*(?:"([^"]*)"|\'([^\']*)\')/';

    /**
     * @param string $mediaBase the media URL, ending in `/media/`
     * @param Report $report collects the removed directives
     */
    public static function resolve(string $html, string $mediaBase, Report $report): string
    {
        return (string) preg_replace_callback(self::DIRECTIVE, static function (array $match) use ($mediaBase, $report): string {
            [, $closing, $name, $body] = $match;
            if ($closing !== '') {
                return '';
            }
            $name = strtolower($name);
            $params = self::params($body);
            switch ($name) {
                case 'media':
                    return self::attribute(self::mediaUrl($params['url'] ?? null, $mediaBase) ?? '');
                case 'store':
                    return self::attribute(self::storePath($params['direct_url'] ?? $params['url'] ?? '') ?? '');
                case 'trans':
                    // Unmatched groups as null, so a single-quoted text is not taken for an empty double-quoted one.
                    preg_match(self::TRANS_TEXT, str_replace('&quot;', '"', $body), $text, PREG_UNMATCHED_AS_NULL);
                    return self::attribute($text[1] ?? $text[2] ?? '');
                default:
                    $what = $params['type'] ?? $params['id'] ?? $params['class'] ?? null;
                    $report->add($what === null || $what === ''
                        ? sprintf('The {{%s}} directive', $name)
                        : sprintf('The {{%s}} directive (%s)', $name, $what));
                    return '';
            }
        }, $html);
    }

    /** @return array<string, string> */
    private static function params(string $body): array
    {
        $params = [];
        preg_match_all(self::PARAM, str_replace('&quot;', '"', $body), $matches, PREG_SET_ORDER | PREG_UNMATCHED_AS_NULL);
        foreach ($matches as $match) {
            $params[strtolower($match[1])] = $match[2] ?? $match[3] ?? $match[4] ?? '';
        }
        return $params;
    }

    private static function mediaUrl(?string $path, string $mediaBase): ?string
    {
        if ($path === null || $path === '') {
            return null;
        }
        $path = ltrim($path, '/');
        if (preg_match('#^[a-z][a-z0-9+.-]*:|^//#i', $path) === 1) {
            return null;
        }
        return $mediaBase . $path;
    }

    private static function storePath(string $path): ?string
    {
        $path = ltrim($path, '/');
        if (preg_match('#^[a-z][a-z0-9+.-]*:|^//#i', $path) === 1) {
            return null;
        }
        return '/' . $path;
    }

    private static function attribute(string $value): string
    {
        return htmlspecialchars($value, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }
}
