<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model;

/**
 * Plain curl, so the time limit covers the whole request and redirects are never followed.
 */
class CurlSender implements SenderInterface
{
    public function post(string $url, string $body, array $headers, int $timeoutSeconds): SendResult
    {
        $lines = [];
        foreach ($headers as $name => $value) {
            $lines[] = $name . ': ' . $value;
        }
        $handle = curl_init($url);
        if ($handle === false) {
            return new SendResult(0, 'curl_init failed');
        }
        curl_setopt_array($handle, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_HTTPHEADER => $lines,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CONNECTTIMEOUT => $timeoutSeconds,
            CURLOPT_TIMEOUT => $timeoutSeconds,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
        ]);
        $response = curl_exec($handle);
        $status = (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
        $error = $response === false ? curl_error($handle) : null;
        if ($error === null && ($status < 200 || $status >= 300)) {
            $error = sprintf('HTTP %d: %s', $status, substr(preg_replace('/\s+/', ' ', (string) $response) ?? '', 0, 160));
        }
        return new SendResult($response === false ? 0 : $status, $error);
    }
}
