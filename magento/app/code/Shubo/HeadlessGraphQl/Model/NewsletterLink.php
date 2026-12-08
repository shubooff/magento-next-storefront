<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Model;

use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\GraphQl\Exception\GraphQlInputException;
use Magento\Newsletter\Model\ResourceModel\Subscriber as SubscriberResource;
use Magento\Newsletter\Model\Subscriber;
use Magento\Newsletter\Model\SubscriberFactory;
use Magento\Store\Model\StoreManagerInterface;

/**
 * The links in Magento's newsletter e-mails, `newsletter/subscriber/confirm/id/<id>/code/<code>/` and
 * `newsletter/subscriber/unsubscribe/id/<id>/code/<code>/` (spec 08 section 5, D-136): what core's Luma controllers do
 * with them, for `confirmNewsletterSubscription` and `unsubscribeNewsletterByCode`.
 *
 * Differences from the Luma controllers: the code is compared in constant time (the model compares with `==`); the
 * subscriber must belong to the request's website; and a confirmation link confirms only a subscription that waits for
 * it (`NOT_ACTIVE`). An already confirmed one answers `SUBSCRIBED` without a second e-mail, and an old link of a
 * subscriber who has since unsubscribed, or whose account waits for its own confirmation (`UNCONFIRMED`), is refused
 * instead of subscribing them again. Two confirmations of one link at once (a mail scanner and the subscriber) confirm
 * once: the first takes the subscription with a conditional update, and only it runs core's `confirm()`, which saves
 * and sends the success e-mail; the other answers `SUBSCRIBED`. Every refusal is the same `graphql-input` error, so an answer does not tell
 * whether the subscriber exists.
 */
class NewsletterLink
{
    /** The longest code accepted: Magento's are 32 characters (`Subscriber::randomSequence()`). */
    public const MAX_CODE_LENGTH = 64;

    /** Core's `SubscriptionStatusesEnum` names (`module-newsletter-graph-ql/etc/graphql/di.xml`). */
    private const STATUS_NAMES = [
        Subscriber::STATUS_SUBSCRIBED => 'SUBSCRIBED',
        Subscriber::STATUS_NOT_ACTIVE => 'NOT_ACTIVE',
        Subscriber::STATUS_UNSUBSCRIBED => 'UNSUBSCRIBED',
        Subscriber::STATUS_UNCONFIRMED => 'UNCONFIRMED',
    ];

    public function __construct(
        private readonly SubscriberFactory $subscribers,
        private readonly StoreManagerInterface $storeManager,
        private readonly SubscriberResource $resource
    ) {
    }

    /**
     * Confirms the subscription the link is for; answers the subscriber's status name.
     *
     * @throws GraphQlInputException when the link is not valid for this website
     */
    public function confirm(int $id, string $code, int $websiteId): string
    {
        $subscriber = $this->subscriber($id, $code, $websiteId);
        $status = (int) $subscriber->getData('subscriber_status');
        if ($status === Subscriber::STATUS_SUBSCRIBED) {
            return self::STATUS_NAMES[$status];
        }
        if ($status !== Subscriber::STATUS_NOT_ACTIVE) {
            throw self::invalid();
        }
        if (!$this->claim($id)) {
            // Another request confirmed it since it was loaded (or changed it otherwise).
            $now = (int) $this->subscribers->create()->load($id)->getData('subscriber_status');
            if ($now === Subscriber::STATUS_SUBSCRIBED) {
                return self::STATUS_NAMES[$now];
            }
            throw self::invalid();
        }
        if (!$subscriber->confirm($code)) {
            throw self::invalid();
        }
        return self::name($subscriber);
    }

    /** Moves a waiting subscription to subscribed in one statement; true for the one request that did. */
    private function claim(int $id): bool
    {
        return $this->resource->getConnection()->update(
            $this->resource->getMainTable(),
            ['subscriber_status' => Subscriber::STATUS_SUBSCRIBED],
            ['subscriber_id = ?' => $id, 'subscriber_status = ?' => Subscriber::STATUS_NOT_ACTIVE]
        ) === 1;
    }

    /**
     * Unsubscribes the subscriber the link is for (Magento sends its unsubscription e-mail when the status changes);
     * answers the subscriber's status name.
     *
     * @throws GraphQlInputException when the link is not valid for this website
     */
    public function unsubscribe(int $id, string $code, int $websiteId): string
    {
        $subscriber = $this->subscriber($id, $code, $websiteId);
        // The model's own check (`check_code`, compared with `==`) passes: the code is already the subscriber's.
        $subscriber->setData('check_code', $code)->unsubscribe();
        return self::name($subscriber);
    }

    private function subscriber(int $id, string $code, int $websiteId): Subscriber
    {
        if ($id < 1 || $code === '' || strlen($code) > self::MAX_CODE_LENGTH) {
            throw self::invalid();
        }
        $subscriber = $this->subscribers->create()->load($id);
        $stored = (string) $subscriber->getCode();
        if ((int) $subscriber->getId() !== $id || $stored === '' || !hash_equals($stored, $code)) {
            throw self::invalid();
        }
        try {
            $subscriberWebsite = (int) $this->storeManager->getStore((int) $subscriber->getData('store_id'))->getWebsiteId();
        } catch (NoSuchEntityException) {
            throw self::invalid();
        }
        if ($subscriberWebsite !== $websiteId) {
            throw self::invalid();
        }
        return $subscriber;
    }

    private static function name(Subscriber $subscriber): string
    {
        return self::STATUS_NAMES[(int) $subscriber->getData('subscriber_status')] ?? 'NOT_ACTIVE';
    }

    private static function invalid(): GraphQlInputException
    {
        return new GraphQlInputException(__('This newsletter link is not valid.'));
    }
}
