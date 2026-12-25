<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Unit\Model;

use Magento\Framework\App\ResourceConnection;
use Magento\Framework\GraphQl\Exception\GraphQlNoSuchEntityException;
use Magento\Shipping\Helper\Data as ShippingHelper;
use Magento\Store\Model\StoreManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Shubo\HeadlessGraphQl\Model\ShipmentTracks;

/**
 * What `shipmentTrackingByHash` refuses before it reads anything (P6-11): the database is not asked. What it answers is
 * `Test/Integration/ShipmentTrackingByHashTest.php`'s.
 */
class ShipmentTracksTest extends TestCase
{
    /**
     * @return array<string, array{string, array<string, mixed>}> the hash, and what core's helper reads from it
     */
    public static function unreadable(): array
    {
        $link = ['key' => 'ship_id', 'id' => 5, 'hash' => 'code'];
        return [
            'empty' => ['', $link],
            'too long' => [str_repeat('a', ShipmentTracks::MAX_HASH_LENGTH + 1), $link],
            'characters Magento never writes' => ['c2hpcF9pZDo1 Y29kZQ', $link],
            'a line break at the end' => ["c2hpcF9pZDo1\n", $link],
            'nothing in it' => ['c2hpcF9pZA~~', []],
            'no ID' => ['c2hpcF9pZDo6Y29kZQ~~', ['id' => 0] + $link],
            'no code' => ['c2hpcF9pZDo1Og~~', ['hash' => ''] + $link],
        ];
    }

    /**
     * @param array<string, mixed> $link
     */
    #[DataProvider('unreadable')]
    public function testAHashThatIsNoLinkIsRefusedUnread(string $hash, array $link): void
    {
        $shipping = $this->createStub(ShippingHelper::class);
        $shipping->method('decodeTrackingHash')->willReturn($link);
        $resource = $this->createMock(ResourceConnection::class);
        $resource->expects($this->never())->method('getConnection');
        $this->expectException(GraphQlNoSuchEntityException::class);
        $this->expectExceptionMessage('This tracking link is not valid.');
        (new ShipmentTracks($shipping, $resource, $this->createStub(StoreManagerInterface::class)))->find($hash, 1);
    }
}
