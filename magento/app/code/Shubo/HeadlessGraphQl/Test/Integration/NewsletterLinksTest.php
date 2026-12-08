<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Integration;

use Laminas\Http\Headers;
use Magento\Framework\App\Request\Http;
use Magento\Framework\GraphQl\Schema\Type\TypeRegistry;
use Magento\Framework\ObjectManagerInterface;
use Magento\GraphQl\Controller\GraphQl;
use Magento\Newsletter\Model\Subscriber;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;

/**
 * `confirmNewsletterSubscription` and `unsubscribeNewsletterByCode` through Magento's GraphQL controller (D-136),
 * with a subscriber saved as core's guest subscription with confirmation on saves one, and the link format the
 * storefront's routes read (`/newsletter/subscriber/<action>/id/<id>/code/<code>/`).
 *
 * @magentoAppArea graphql
 * @magentoDbIsolation enabled
 */
class NewsletterLinksTest extends TestCase
{
    private ObjectManagerInterface $om;

    protected function setUp(): void
    {
        $this->om = Bootstrap::getObjectManager();
    }

    private function subscriber(int $status = Subscriber::STATUS_NOT_ACTIVE): Subscriber
    {
        /** @var Subscriber $subscriber */
        $subscriber = $this->om->create(Subscriber::class);
        $subscriber->setSubscriberConfirmCode($subscriber->randomSequence());
        $subscriber->setSubscriberEmail('shubo-it-newsletter-' . bin2hex(random_bytes(4)) . '@example.com');
        $subscriber->setStoreId(1);
        $subscriber->setStatus($status);
        $subscriber->save();
        return $subscriber;
    }

    private function storedStatus(Subscriber $subscriber): int
    {
        return (int) $this->om->create(Subscriber::class)->load($subscriber->getId())->getSubscriberStatus();
    }

    /**
     * @return array{data?: array<string, mixed>, errors?: list<array<string, mixed>>}
     */
    private function mutate(string $field, int $id, string $code): array
    {
        $this->om->get(TypeRegistry::class)->_resetState();
        $request = $this->om->create(Http::class);
        $request->setPathInfo('/graphql');
        $request->setMethod('POST');
        $request->setContent(json_encode([
            'query' => "mutation Link(\$id: Int!, \$code: String!) { $field(input: { id: \$id, code: \$code }) { status } }",
            'variables' => ['id' => $id, 'code' => $code],
        ], JSON_THROW_ON_ERROR));
        $request->setHeaders($this->om->create(Headers::class)->addHeaders(['Content-Type' => 'application/json']));
        $response = $this->om->create(GraphQl::class)->dispatch($request);
        return json_decode((string) $response->getContent(), true, flags: JSON_THROW_ON_ERROR);
    }

    /** @param array{data?: array<string, mixed>, errors?: list<array<string, mixed>>} $output */
    private function assertRefused(array $output): void
    {
        $this->assertSame('graphql-input', $output['errors'][0]['extensions']['category'] ?? null, json_encode($output));
        $this->assertSame('This newsletter link is not valid.', $output['errors'][0]['message'] ?? null);
    }

    public function testTheEmailLinksHaveThePathTheStorefrontReads(): void
    {
        $subscriber = $this->subscriber();
        $suffix = '/id/' . $subscriber->getId() . '/code/' . $subscriber->getCode() . '/';
        $this->assertStringEndsWith('/newsletter/subscriber/confirm' . $suffix, $subscriber->getConfirmationLink());
        $this->assertStringEndsWith('/newsletter/subscriber/unsubscribe' . $suffix, $subscriber->getUnsubscriptionLink());
    }

    public function testTheConfirmationLinkConfirmsOnceAndThenAnswersSubscribed(): void
    {
        $subscriber = $this->subscriber();
        $output = $this->mutate('confirmNewsletterSubscription', (int) $subscriber->getId(), $subscriber->getCode());
        $this->assertSame('SUBSCRIBED', $output['data']['confirmNewsletterSubscription']['status'] ?? null, json_encode($output));
        $this->assertSame(Subscriber::STATUS_SUBSCRIBED, $this->storedStatus($subscriber));

        $again = $this->mutate('confirmNewsletterSubscription', (int) $subscriber->getId(), $subscriber->getCode());
        $this->assertSame('SUBSCRIBED', $again['data']['confirmNewsletterSubscription']['status'] ?? null, json_encode($again));
    }

    public function testAWrongCodeOrIdChangesNothing(): void
    {
        $subscriber = $this->subscriber();
        $wrong = str_repeat('0', strlen($subscriber->getCode()));
        $this->assertRefused($this->mutate('confirmNewsletterSubscription', (int) $subscriber->getId(), $wrong));
        $this->assertRefused($this->mutate('unsubscribeNewsletterByCode', (int) $subscriber->getId(), $wrong));
        $this->assertRefused($this->mutate('unsubscribeNewsletterByCode', (int) $subscriber->getId() + 1000, $subscriber->getCode()));
        $this->assertSame(Subscriber::STATUS_NOT_ACTIVE, $this->storedStatus($subscriber));
    }

    public function testTheUnsubscribeLinkUnsubscribesAndTheOldConfirmationLinkThenFails(): void
    {
        $subscriber = $this->subscriber(Subscriber::STATUS_SUBSCRIBED);
        $output = $this->mutate('unsubscribeNewsletterByCode', (int) $subscriber->getId(), $subscriber->getCode());
        $this->assertSame('UNSUBSCRIBED', $output['data']['unsubscribeNewsletterByCode']['status'] ?? null, json_encode($output));
        $this->assertSame(Subscriber::STATUS_UNSUBSCRIBED, $this->storedStatus($subscriber));

        $again = $this->mutate('unsubscribeNewsletterByCode', (int) $subscriber->getId(), $subscriber->getCode());
        $this->assertSame('UNSUBSCRIBED', $again['data']['unsubscribeNewsletterByCode']['status'] ?? null, json_encode($again));

        $this->assertRefused($this->mutate('confirmNewsletterSubscription', (int) $subscriber->getId(), $subscriber->getCode()));
        $this->assertSame(Subscriber::STATUS_UNSUBSCRIBED, $this->storedStatus($subscriber));
    }
}
