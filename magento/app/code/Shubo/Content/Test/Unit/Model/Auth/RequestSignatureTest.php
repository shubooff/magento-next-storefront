<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Unit\Model\Auth;

use PHPUnit\Framework\TestCase;
use Shubo\Content\Model\Auth\RequestSignature;
use Shubo\Content\Model\Auth\SignedRequest;

class RequestSignatureTest extends TestCase
{
    private const SECRET = 'unit-secret-0123456789abcdef0123456789abcdef';
    private const NOW = 1_800_000_000;
    private const PATH = '/rest/V1/shubo-content/document/cms-page/4/draft';
    private const BODY = '{"json":"{}","lock_version":3}';

    private RequestSignature $signature;

    protected function setUp(): void
    {
        $this->signature = new RequestSignature();
    }

    public function testTheWireFormatOfTheSpec(): void
    {
        $expected = 'v1=' . hash_hmac('sha256', '1800000000.PUT.' . self::PATH . '.' . self::BODY, self::SECRET);
        $this->assertSame($expected, $this->signature->sign(self::SECRET, '1800000000', 'put', self::PATH, self::BODY));
    }

    /** The same vector is in the storefront's tests/unit/editor-rest.test.ts, so both sides sign alike. */
    public function testTheSharedVectorWithTheStorefront(): void
    {
        $this->assertSame(
            'v1=4c216d8835abbb75934b0112c1bfee946e0cd0b6f2c91d1e0cee60293981d8fc',
            $this->signature->sign(
                'shared-vector-secret-0123456789abcdef',
                '1795000000',
                'post',
                '/rest/V1/shubo-content/editor-session/exchange?b=2&a=1',
                '{"code":"ab"}'
            )
        );
    }

    public function testAcceptsASignedRequestWithinTheWindow(): void
    {
        foreach ([0, 60, -60] as $skew) {
            $request = $this->signed((string) (self::NOW + $skew));
            $this->assertTrue($this->signature->verify(self::SECRET, $request, self::NOW), "skew $skew");
        }
    }

    public function testRejectsATimestampOutsideTheWindow(): void
    {
        foreach ([61, -61, -3600] as $skew) {
            $request = $this->signed((string) (self::NOW + $skew));
            $this->assertFalse($this->signature->verify(self::SECRET, $request, self::NOW), "skew $skew");
        }
    }

    public function testRejectsAChangedRequest(): void
    {
        $good = $this->signed((string) self::NOW);
        $changes = [
            'method' => new SignedRequest('POST', $good->pathWithQuery, $good->body, $good->timestamp, $good->signature, ''),
            'path' => new SignedRequest('PUT', self::PATH . '?x=1', $good->body, $good->timestamp, $good->signature, ''),
            'body' => new SignedRequest('PUT', self::PATH, '{"json":"{}","lock_version":4}', $good->timestamp, $good->signature, ''),
            'timestamp' => new SignedRequest('PUT', self::PATH, self::BODY, (string) (self::NOW + 1), $good->signature, ''),
            'no signature' => new SignedRequest('PUT', self::PATH, self::BODY, $good->timestamp, '', ''),
            'odd timestamp' => new SignedRequest('PUT', self::PATH, self::BODY, ' ' . self::NOW, $good->signature, ''),
        ];
        foreach ($changes as $name => $request) {
            $this->assertFalse($this->signature->verify(self::SECRET, $request, self::NOW), $name);
        }
    }

    public function testTheQueryIsSignedSortedSoVarnishsReorderingDoesNotMatter(): void
    {
        $this->assertSame('/a?page=2&z=1', RequestSignature::canonicalPath('/a?z=1&page=2'));
        $this->assertSame('/a?page=2', RequestSignature::canonicalPath('/a?page=2&'));
        $this->assertSame('/a', RequestSignature::canonicalPath('/a?'));
        $this->assertSame('/a', RequestSignature::canonicalPath('/a'));

        $ts = (string) self::NOW;
        $signedAsSent = $this->signature->sign(self::SECRET, $ts, 'GET', '/r?z=1&page=2', '');
        $asReceived = new SignedRequest('GET', '/r?page=2&z=1', '', $ts, $signedAsSent, '');
        $this->assertTrue($this->signature->verify(self::SECRET, $asReceived, self::NOW));
        $changed = new SignedRequest('GET', '/r?page=3&z=1', '', $ts, $signedAsSent, '');
        $this->assertFalse($this->signature->verify(self::SECRET, $changed, self::NOW));
    }

    public function testRejectsEverythingWithoutAProperSecret(): void
    {
        $request = $this->signed((string) self::NOW);
        $this->assertFalse($this->signature->verify('', $request, self::NOW));
        $this->assertFalse($this->signature->verify('other-secret-0123456789abcdef0123456789', $request, self::NOW));
        $short = 'short';
        $signed = new SignedRequest('PUT', self::PATH, self::BODY, (string) self::NOW,
            $this->signature->sign($short, (string) self::NOW, 'PUT', self::PATH, self::BODY), '');
        $this->assertFalse($this->signature->verify($short, $signed, self::NOW));
    }

    private function signed(string $timestamp): SignedRequest
    {
        return new SignedRequest(
            'PUT',
            self::PATH,
            self::BODY,
            $timestamp,
            $this->signature->sign(self::SECRET, $timestamp, 'PUT', self::PATH, self::BODY),
            'token'
        );
    }
}
