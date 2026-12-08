<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model;

/**
 * Which Magento cache tags leave Magento, which are immediate, and which family each collapses into
 * (spec 08, sections 4.1 and 4.3). Pure; no Magento dependencies.
 */
final class TagRules
{
    public const FLUSH_ALL = '*';

    public const FAMILY_PRODUCT = 'cat_p';
    public const FAMILY_CATEGORY = 'cat_c';
    public const FAMILY_CMS_PAGE = 'cms_p';
    public const FAMILY_CMS_BLOCK = 'cms_b';

    /** Longest tag the outbox stores; the storefront's own limit (256 bytes) is checked after enrichment. */
    public const MAX_STORED_LENGTH = 300;

    private const CONFIG = '/^(gql_store_config(_\d+)?|gql_currency(_.+)?|gql_country(_.+)?|store|store_group|website)$/s';

    private const ACCEPTED = [
        '/^cat_p(_[1-9]\d*)?$/',
        '/^cat_c(_[1-9]\d*)?$/',
        '/^cat_c_p(_[1-9]\d*)?$/',
        '/^cms_p(_[1-9]\d*)?$/',
        '/^cms_b(_.+)?$/s',
        '/^nav:[a-z0-9_]+$/',
        self::CONFIG,
    ];

    public static function accepts(string $tag): bool
    {
        if ($tag === self::FLUSH_ALL) {
            return true;
        }
        if ($tag === '' || strlen($tag) > self::MAX_STORED_LENGTH) {
            return false;
        }
        foreach (self::ACCEPTED as $pattern) {
            if (preg_match($pattern, $tag) === 1) {
                return true;
            }
        }
        return false;
    }

    /** Individual CMS tags and the tags that become config:<store>. Never a bare tag or the flush-all marker. */
    public static function isImmediate(string $tag): bool
    {
        return preg_match('/^(cms_p_[1-9]\d*|cms_b_.+)$/s', $tag) === 1 || self::isConfig($tag);
    }

    public static function isConfig(string $tag): bool
    {
        return preg_match(self::CONFIG, $tag) === 1;
    }

    /** The store ID of gql_store_config_<id>, or null when the tag concerns every store. */
    public static function configStoreId(string $tag): ?int
    {
        return preg_match('/^gql_store_config_(\d+)$/', $tag, $m) === 1 ? (int) $m[1] : null;
    }

    public static function productId(string $tag): ?int
    {
        return preg_match('/^cat_p_([1-9]\d*)$/', $tag, $m) === 1 ? (int) $m[1] : null;
    }

    /** The collapsible family of a tag, or null for tags that are never collapsed (config, navigation). */
    public static function family(string $tag): ?string
    {
        return match (true) {
            preg_match('/^cat_p(_\d+)?$/', $tag) === 1, str_starts_with($tag, 'sku:') => self::FAMILY_PRODUCT,
            preg_match('/^cat_c(_p)?(_\d+)?$/', $tag) === 1 => self::FAMILY_CATEGORY,
            preg_match('/^cms_p(_\d+)?$/', $tag) === 1 => self::FAMILY_CMS_PAGE,
            str_starts_with($tag, 'cms_b') => self::FAMILY_CMS_BLOCK,
            default => null,
        };
    }

    /** cat_p, cat_c, cat_c_p, cms_p, cms_b */
    public static function isBare(string $tag): bool
    {
        return in_array($tag, ['cat_p', 'cat_c', 'cat_c_p', 'cms_p', 'cms_b'], true);
    }

    /**
     * The form the storefront's tags use for SKUs and block identifiers (spec 01, section 4): PHP's trim()
     * and a UTF-8 lower-case, because Magento matches them case-insensitively and trims them on save.
     */
    public static function normalise(string $value): string
    {
        return mb_strtolower(trim($value), 'UTF-8');
    }

    /** A tag the storefront can carry: at most 256 bytes, no comma (Vercel's limits). */
    public static function isSendable(string $tag): bool
    {
        return $tag !== '' && strlen($tag) <= 256 && !str_contains($tag, ',');
    }
}
