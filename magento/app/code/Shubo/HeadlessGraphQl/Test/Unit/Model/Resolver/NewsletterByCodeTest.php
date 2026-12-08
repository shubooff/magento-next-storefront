<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Unit\Model\Resolver;

use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
use PHPUnit\Framework\TestCase;
use Shubo\HeadlessGraphQl\Model\NewsletterLink;
use Shubo\HeadlessGraphQl\Model\Resolver\ConfirmNewsletterSubscription;
use Shubo\HeadlessGraphQl\Model\Resolver\UnsubscribeNewsletterByCode;

/**
 * The two newsletter mutations pass the link's ID and code and the request's website to `NewsletterLink` (D-136).
 */
class NewsletterByCodeTest extends TestCase
{
    private function context(int $websiteId): object
    {
        $store = new class($websiteId) {
            public function __construct(private readonly int $websiteId)
            {
            }

            public function getWebsiteId(): int
            {
                return $this->websiteId;
            }
        };
        $attributes = new class($store) {
            public function __construct(private readonly object $store)
            {
            }

            public function getStore(): object
            {
                return $this->store;
            }
        };
        return new class($attributes) {
            public function __construct(private readonly object $attributes)
            {
            }

            public function getExtensionAttributes(): object
            {
                return $this->attributes;
            }
        };
    }

    public function testConfirmPassesTheLinkAndTheWebsite(): void
    {
        $links = $this->createMock(NewsletterLink::class);
        $links->expects($this->once())->method('confirm')->with(7, 'code', 3)->willReturn('SUBSCRIBED');
        $links->expects($this->never())->method('unsubscribe');
        $answer = (new ConfirmNewsletterSubscription($links))->resolve(
            $this->createStub(Field::class),
            $this->context(3),
            $this->createStub(ResolveInfo::class),
            null,
            ['input' => ['id' => 7, 'code' => 'code']]
        );
        $this->assertSame(['status' => 'SUBSCRIBED'], $answer);
    }

    public function testUnsubscribePassesTheLinkAndTheWebsite(): void
    {
        $links = $this->createMock(NewsletterLink::class);
        $links->expects($this->once())->method('unsubscribe')->with(9, 'other', 1)->willReturn('UNSUBSCRIBED');
        $links->expects($this->never())->method('confirm');
        $answer = (new UnsubscribeNewsletterByCode($links))->resolve(
            $this->createStub(Field::class),
            $this->context(1),
            $this->createStub(ResolveInfo::class),
            null,
            ['input' => ['id' => 9, 'code' => 'other']]
        );
        $this->assertSame(['status' => 'UNSUBSCRIBED'], $answer);
    }

    public function testAMissingInputReachesTheChecksAsEmpty(): void
    {
        $links = $this->createMock(NewsletterLink::class);
        $links->expects($this->once())->method('confirm')->with(0, '', 1)->willReturn('SUBSCRIBED');
        (new ConfirmNewsletterSubscription($links))->resolve(
            $this->createStub(Field::class),
            $this->context(1),
            $this->createStub(ResolveInfo::class),
            null,
            null
        );
    }
}
