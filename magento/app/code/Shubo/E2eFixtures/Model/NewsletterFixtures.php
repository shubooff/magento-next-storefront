<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Customer\Api\CustomerRepositoryInterface;
use Magento\Framework\App\Area;
use Magento\Framework\App\TemplateTypesInterface;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Newsletter\Model\Queue\TransportBuilder;
use Magento\Newsletter\Model\ResourceModel\Subscriber as SubscriberResource;
use Magento\Newsletter\Model\Subscriber;
use Magento\Newsletter\Model\SubscriberFactory;
use Magento\Newsletter\Model\Template\Filter;
use Magento\Newsletter\Model\TemplateFactory;
use Magento\Store\Model\StoreManagerInterface;

/**
 * Magento's newsletter e-mails for the storefront's e-mail link test (P5-5, spec 05 check 10), for guest subscribers
 * with a test address (`e2e-…@example.com`) in the default store:
 *
 * - **The confirmation request:** what core's `SubscriptionManager::subscribe()` does for a guest when the store asks
 *   for a confirmation (`newsletter/subscription/confirm`, off by default and on nowhere here): the subscriber waits
 *   (`NOT_ACTIVE`) with a code, and Magento's own e-mail `subscr_confirm` carries its link. No configuration is
 *   written, so other test runs on the same Magento see no change.
 * - **A newsletter:** what core's `Queue::sendPerSubscriber()` sends one subscriber, with core's default newsletter
 *   text (`Template::getTemplateText()`, the unsubscribe link), without a queue: no newsletter queue rows are left.
 */
class NewsletterFixtures
{
    public const ISSUE_SUBJECT = 'E2E newsletter';

    public function __construct(
        private readonly SubscriberFactory $subscribers,
        private readonly SubscriberResource $subscriberResource,
        private readonly StoreManagerInterface $storeManager,
        private readonly TemplateFactory $templates,
        private readonly Filter $filter,
        private readonly TransportBuilder $transportBuilder,
        private readonly CustomerRepositoryInterface $customers
    ) {
    }

    /**
     * Subscribes a test address as a guest that has to confirm, and sends Magento's confirmation request; answers the
     * subscriber's ID.
     *
     * @throws NoSuchEntityException for an address that is not a test address, or is a customer's
     */
    public function requestConfirmation(string $email): int
    {
        $store = $this->storeManager->getStore('default');
        $subscriber = $this->load($email);
        // Only guests: a customer's subscription (a fixture customer's included) would keep the change, since
        // `--remove` deletes only guest rows and `reset` puts no subscription back; and core gives a guest row with a
        // customer's address to that customer when the customer next subscribes.
        if (($subscriber->getId() && (int) $subscriber->getData('customer_id') !== 0) || $this->isCustomer($email)) {
            throw new NoSuchEntityException(__('The test address is a customer\'s.'));
        }
        if (!$subscriber->getId()) {
            $subscriber->setSubscriberConfirmCode($subscriber->randomSequence());
            $subscriber->setSubscriberEmail($email);
        }
        $subscriber->setStatus(Subscriber::STATUS_NOT_ACTIVE)->setStoreId((int) $store->getId())->save();
        $subscriber->sendConfirmationRequestEmail();
        return (int) $subscriber->getId();
    }

    /**
     * Sends a test address's subscriber one newsletter with Magento's default text, as a queue would.
     *
     * @throws NoSuchEntityException for an address that is not a test address, or has no subscriber
     */
    public function sendIssue(string $email): void
    {
        $subscriber = $this->load($email);
        if (!$subscriber->getId()) {
            throw new NoSuchEntityException(__('The test address has no subscriber.'));
        }
        $storeId = (int) $subscriber->getStoreId();
        $this->transportBuilder->setTemplateData([
            'template_subject' => self::ISSUE_SUBJECT,
            // Core's default text is a translated phrase, which the filter takes only as a string.
            'template_text' => (string) $this->templates->create()->getTemplateText(),
            'template_styles' => '',
            'template_filter' => $this->filter,
            'template_type' => TemplateTypesInterface::TYPE_HTML,
        ]);
        $this->transportBuilder->setTemplateOptions(['area' => Area::AREA_FRONTEND, 'store' => $storeId])
            ->setTemplateVars([
                'subscriber' => $subscriber,
                'subscriber_data' => ['unsubscription_link' => $subscriber->getUnsubscriptionLink()],
            ])
            ->setFromByScope('general', $storeId)
            ->addTo($email)
            ->getTransport()
            ->sendMessage();
    }

    /** Deletes the guest subscribers of test addresses; answers how many. */
    public function remove(): int
    {
        return $this->subscriberResource->getConnection()->delete($this->subscriberResource->getMainTable(), [
            'customer_id = ?' => 0,
            'subscriber_email LIKE ?' => 'e2e-%@example.com',
        ]);
    }

    private function isCustomer(string $email): bool
    {
        try {
            $this->customers->get($email, (int) $this->storeManager->getStore('default')->getWebsiteId());
            return true;
        } catch (NoSuchEntityException) {
            return false;
        }
    }

    private function load(string $email): Subscriber
    {
        if (!CartLifecycle::isTestAddress($email)) {
            throw new NoSuchEntityException(__('Not a test address.'));
        }
        $websiteId = (int) $this->storeManager->getStore('default')->getWebsiteId();
        return $this->subscribers->create()->loadBySubscriberEmail($email, $websiteId);
    }
}
