<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Convert;

/** Lengths as the storefront's Zod schemas count them: UTF-16 code units, JavaScript's `string.length`. */
final class Text
{
    public static function length(string $text): int
    {
        return intdiv(strlen((string) mb_convert_encoding($text, 'UTF-16LE', 'UTF-8')), 2);
    }

    /** The text cut to at most `$max` UTF-16 code units, never inside a character. */
    public static function cut(string $text, int $max): string
    {
        if (self::length($text) <= $max) {
            return $text;
        }
        $out = '';
        $units = 0;
        foreach (mb_str_split($text) as $char) {
            $width = mb_ord($char) > 0xFFFF ? 2 : 1;
            if ($units + $width > $max) {
                break;
            }
            $out .= $char;
            $units += $width;
        }
        return $out;
    }

    /** White space collapsed as a browser shows it (no-break spaces kept), trimmed. */
    public static function plain(string $text): string
    {
        return trim((string) preg_replace('/[ \t\n\r\f]+/', ' ', $text), " \t\n\r\f");
    }
}
