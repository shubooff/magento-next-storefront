<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Auth;

/**
 * The storefront's HMAC over an editor call: `v1=` + hex HMAC-SHA256(secret, timestamp + "." + METHOD + "." +
 * path-with-query + "." + raw body), with the timestamp within 60 seconds of Magento's clock (spec 04, section 5).
 *
 * The query is signed with its `&`-separated parts sorted bytewise (`canonicalPath`): Varnish sorts queries of two
 * or more parameters before Magento sees them, so both sides sort the same way whatever order was sent.
 */
class RequestSignature
{
    public const WINDOW_SECONDS = 60;
    public const MIN_SECRET_LENGTH = 32;

    public function sign(string $secret, string $timestamp, string $method, string $pathWithQuery, string $body): string
    {
        $payload = $timestamp . '.' . strtoupper($method) . '.' . self::canonicalPath($pathWithQuery) . '.' . $body;
        return 'v1=' . hash_hmac('sha256', $payload, $secret);
    }

    /** The path with its query's parts sorted bytewise and empty parts dropped; no query, no `?`. */
    public static function canonicalPath(string $pathWithQuery): string
    {
        $at = strpos($pathWithQuery, '?');
        if ($at === false) {
            return $pathWithQuery;
        }
        $parts = array_values(array_filter(explode('&', substr($pathWithQuery, $at + 1)), fn ($p) => $p !== ''));
        sort($parts, SORT_STRING);
        $path = substr($pathWithQuery, 0, $at);
        return $parts === [] ? $path : $path . '?' . implode('&', $parts);
    }

    public function verify(string $secret, SignedRequest $request, int $now): bool
    {
        if (strlen($secret) < self::MIN_SECRET_LENGTH || !ctype_digit($request->timestamp)
            || abs($now - (int) $request->timestamp) > self::WINDOW_SECONDS) {
            return false;
        }
        $expected = $this->sign(
            $secret,
            $request->timestamp,
            $request->method,
            $request->pathWithQuery,
            $request->body
        );
        return hash_equals($expected, $request->signature);
    }
}
