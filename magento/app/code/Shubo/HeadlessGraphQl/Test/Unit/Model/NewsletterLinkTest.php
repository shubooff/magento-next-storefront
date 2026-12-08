<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Unit\Model;

use Magento\Framework\DB\Adapter\AdapterInterface;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\GraphQl\Exception\GraphQlInputException;
use Magento\Newsletter\Model\ResourceModel\Subscriber as SubscriberResource;
use Magento\Newsletter\Model\Subscriber;
use Magento\Newsletter\Model\SubscriberFactory;
use Magento\Store\Api\Data\StoreInterface;
use Magento\Store\Model\StoreManagerInterface;
use PHPUnit\Framework\TestCase;
use Shubo\HeadlessGraphQl\Model\NewsletterLink;

/**
 * The newsletter links' checks and outcomes (D-136), with a subscriber whose data the test sets.
 */
class NewsletterLinkTest extends TestCase
{
    private const CODE = 'abcdefghijklmnopqrstuvwxyz012345';

    /** @var array<string, mixed> */
    private array $data = [];
    private int $confirmed = 0;
    private int $unsubscribed = 0;
    /** Whether another request confirms the subscription between this one's load and its update. */
    private bool $raced = false;
    /** @var list<array{table: string, bind: array<string, mixed>, where: array<string, mixed>}> */
    private array $updates = [];

    /** @param array<string, mixed> $data */
    private function links(array $data, int $storeWebsite = 1, bool $storeExists = true): NewsletterLink
    {
        $this->data = $data + ['subscriber_id' => 7, 'subscriber_confirm_code' => self::CODE, 'store_id' => 1];
        $subscriber = $this->createStub(Subscriber::class);
        $subscriber->method('load')->willReturnSelf();
        $subscriber->method('getId')->willReturnCallback(fn () => $this->data['subscriber_id']);
        $subscriber->method('getCode')->willReturnCallback(fn () => $this->data['subscriber_confirm_code']);
        $subscriber->method('getData')->willReturnCallback(fn (string $key = '') => $this->data[$key] ?? null);
        $subscriber->method('setData')->willReturnCallback(function (string $key, mixed $value) use ($subscriber) {
            $this->data[$key] = $value;
            return $subscriber;
        });
        $subscriber->method('confirm')->willReturnCallback(function (string $code): bool {
            if ($code !== $this->data['subscriber_confirm_code']) {
                return false;
            }
            $this->confirmed++;
            $this->data['subscriber_status'] = Subscriber::STATUS_SUBSCRIBED;
            return true;
        });
        $subscriber->method('unsubscribe')->willReturnCallback(function () use ($subscriber) {
            $this->assertSame($this->data['subscriber_confirm_code'], $this->data['check_code'] ?? null);
            $this->unsubscribed++;
            $this->data['subscriber_status'] = Subscriber::STATUS_UNSUBSCRIBED;
            return $subscriber;
        });
        $factory = $this->createStub(SubscriberFactory::class);
        $factory->method('create')->willReturn($subscriber);

        $store = $this->createStub(StoreInterface::class);
        $store->method('getWebsiteId')->willReturn($storeWebsite);
        $storeManager = $this->createStub(StoreManagerInterface::class);
        if ($storeExists) {
            $storeManager->method('getStore')->willReturn($store);
        } else {
            $storeManager->method('getStore')->willThrowException(new NoSuchEntityException());
        }
        $connection = $this->createStub(AdapterInterface::class);
        $connection->method('update')->willReturnCallback(function (string $table, array $bind, array $where): int {
            $this->updates[] = ['table' => $table, 'bind' => $bind, 'where' => $where];
            if ($this->raced) {
                $this->data['subscriber_status'] = Subscriber::STATUS_SUBSCRIBED;
                return 0;
            }
            return (int) ($this->data['subscriber_status'] === Subscriber::STATUS_NOT_ACTIVE);
        });
        $resource = $this->createStub(SubscriberResource::class);
        $resource->method('getConnection')->willReturn($connection);
        $resource->method('getMainTable')->willReturn('newsletter_subscriber');
        return new NewsletterLink($factory, $storeManager, $resource);
    }

    private function assertInvalid(callable $call): void
    {
        try {
            $call();
            $this->fail('expected the link to be refused');
        } catch (GraphQlInputException $error) {
            $this->assertSame('This newsletter link is not valid.', $error->getMessage());
        }
    }

    public function testConfirmsASubscriptionThatWaitsForIt(): void
    {
        $links = $this->links(['subscriber_status' => Subscriber::STATUS_NOT_ACTIVE]);
        $this->assertSame('SUBSCRIBED', $links->confirm(7, self::CODE, 1));
        $this->assertSame(1, $this->confirmed);
        $this->assertSame([[
            'table' => 'newsletter_subscriber',
            'bind' => ['subscriber_status' => Subscriber::STATUS_SUBSCRIBED],
            'where' => ['subscriber_id = ?' => 7, 'subscriber_status = ?' => Subscriber::STATUS_NOT_ACTIVE],
        ]], $this->updates);
    }

    public function testOfTwoConfirmationsAtOnceOnlyOneConfirmsAndSendsTheEmail(): void
    {
        $links = $this->links(['subscriber_status' => Subscriber::STATUS_NOT_ACTIVE]);
        $this->raced = true;
        $this->assertSame('SUBSCRIBED', $links->confirm(7, self::CODE, 1));
        $this->assertSame(0, $this->confirmed, 'the other request sent the e-mail');
    }

    public function testAConfirmedSubscriptionIsAnsweredUnchanged(): void
    {
        $links = $this->links(['subscriber_status' => Subscriber::STATUS_SUBSCRIBED]);
        $this->assertSame('SUBSCRIBED', $links->confirm(7, self::CODE, 1));
        $this->assertSame(0, $this->confirmed, 'no second confirmation, so no second e-mail');
        $this->assertSame([], $this->updates);
    }

    public function testAnOldConfirmationLinkDoesNotSubscribeAgain(): void
    {
        foreach ([Subscriber::STATUS_UNSUBSCRIBED, Subscriber::STATUS_UNCONFIRMED] as $status) {
            $links = $this->links(['subscriber_status' => $status]);
            $this->assertInvalid(fn () => $links->confirm(7, self::CODE, 1));
            $this->assertSame(0, $this->confirmed);
        }
    }

    public function testUnsubscribes(): void
    {
        foreach ([Subscriber::STATUS_SUBSCRIBED, Subscriber::STATUS_NOT_ACTIVE, Subscriber::STATUS_UNSUBSCRIBED] as $status) {
            $this->unsubscribed = 0;
            $links = $this->links(['subscriber_status' => $status]);
            $this->assertSame('UNSUBSCRIBED', $links->unsubscribe(7, self::CODE, 1));
            $this->assertSame(1, $this->unsubscribed);
        }
    }

    public function testRefusesAWrongCode(): void
    {
        $links = $this->links(['subscriber_status' => Subscriber::STATUS_NOT_ACTIVE]);
        $wrong = substr(self::CODE, 0, -1) . '9';
        $this->assertInvalid(fn () => $links->confirm(7, $wrong, 1));
        $this->assertInvalid(fn () => $links->unsubscribe(7, $wrong, 1));
        $this->assertInvalid(fn () => $links->unsubscribe(7, strtoupper(self::CODE), 1));
        $this->assertSame([0, 0], [$this->confirmed, $this->unsubscribed]);
    }

    public function testRefusesAnUnknownSubscriberOrOneWithoutACode(): void
    {
        $links = $this->links(['subscriber_id' => null, 'subscriber_confirm_code' => null]);
        $this->assertInvalid(fn () => $links->unsubscribe(7, self::CODE, 1));
        $links = $this->links(['subscriber_confirm_code' => '', 'subscriber_status' => Subscriber::STATUS_NOT_ACTIVE]);
        $this->assertInvalid(fn () => $links->confirm(7, '', 1));
        $this->assertInvalid(fn () => $links->unsubscribe(7, 'x', 1));
    }

    public function testRefusesAnInputOutOfRange(): void
    {
        $links = $this->links(['subscriber_status' => Subscriber::STATUS_NOT_ACTIVE]);
        $this->assertInvalid(fn () => $links->confirm(0, self::CODE, 1));
        $this->assertInvalid(fn () => $links->confirm(-7, self::CODE, 1));
        $this->assertInvalid(fn () => $links->confirm(7, str_repeat('a', NewsletterLink::MAX_CODE_LENGTH + 1), 1));
    }

    public function testRefusesASubscriberOfAnotherWebsite(): void
    {
        $links = $this->links(['subscriber_status' => Subscriber::STATUS_NOT_ACTIVE], storeWebsite: 2);
        $this->assertInvalid(fn () => $links->confirm(7, self::CODE, 1));
        $this->assertInvalid(fn () => $links->unsubscribe(7, self::CODE, 1));
        $links = $this->links(['subscriber_status' => Subscriber::STATUS_NOT_ACTIVE], storeExists: false);
        $this->assertInvalid(fn () => $links->unsubscribe(7, self::CODE, 1));
        $this->assertSame([0, 0], [$this->confirmed, $this->unsubscribed]);
    }
}
