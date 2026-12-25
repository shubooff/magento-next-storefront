<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Test\Integration;

use Magento\Catalog\Api\ProductRepositoryInterface;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\ObjectManagerInterface;
use Magento\Quote\Api\CartRepositoryInterface;
use Magento\Quote\Model\Quote;
use Magento\Quote\Model\QuoteFactory;
use Magento\TestFramework\Helper\Bootstrap;
use Magento\TestFramework\Mail\Template\TransportBuilderMock;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Shubo\StripeCompanion\Model\CartMoney;
use Shubo\StripeCompanion\Model\CartWithoutOrder;
use Shubo\StripeCompanion\Model\LostPayment;
use Shubo\StripeCompanion\Model\LostPaymentMail;
use Shubo\StripeCompanion\Model\LostPaymentMailInterface;
use Shubo\StripeCompanion\Model\LostPaymentsInterface;
use Shubo\StripeCompanion\Model\LostPaymentStore;
use Shubo\StripeCompanion\Model\PaymentsInterface;
use Shubo\StripeCompanion\Model\ShopNoticeInterface;
use Shubo\StripeCompanion\Model\ShopNotReachable;
use Shubo\StripeCompanion\Model\TellLostPayments;

/**
 * A payment without an order (D-225) against Magento's own tables and mail: which carts are looked at, and what the two
 * e-mails say.
 *
 * @magentoDbIsolation enabled
 */
class LostPaymentTest extends TestCase
{
    private ObjectManagerInterface $om;
    private ResourceConnection $resource;
    private LostPaymentStore $store;
    private int $now;

    protected function setUp(): void
    {
        $this->om = Bootstrap::getObjectManager();
        $this->resource = $this->om->get(ResourceConnection::class);
        $this->store = $this->om->create(LostPaymentStore::class);
        $this->now = time();
    }

    private function cart(string $number, bool $active = false, string $method = 'stripe_payments', int $age = 1000): int
    {
        $connection = $this->resource->getConnection();
        $connection->insert($this->resource->getTableName('quote'), [
            'store_id' => 1,
            'is_active' => (int) $active,
            'reserved_order_id' => $number,
            'created_at' => gmdate('Y-m-d H:i:s', $this->now - $age - 60),
            'updated_at' => gmdate('Y-m-d H:i:s', $this->now - $age),
        ]);
        $id = (int) $connection->lastInsertId();
        $connection->insert($this->resource->getTableName('quote_payment'), ['quote_id' => $id, 'method' => $method]);
        return $id;
    }

    /** @return list<string> */
    private function due(int $later = 0): array
    {
        return array_values(array_filter(
            array_map(static fn (CartWithoutOrder $cart): string => $cart->orderNumber, $this->store->due($this->now + $later, 500)),
            static fn (string $number): bool => str_starts_with($number, 'shubo-it-')
        ));
    }

    public function testOnlyCardCartsWithoutAnyOrderAreDue(): void
    {
        $lost = $this->cart('shubo-it-lost');
        $this->cart('shubo-it-open', active: true);
        $this->cart('shubo-it-bank', method: 'banktransfer');
        $this->cart('shubo-it-young', age: 60);
        $this->cart('shubo-it-old', age: 40 * 86400);
        $orders = $this->resource->getTableName('sales_order');
        $this->resource->getConnection()->insert($orders, ['quote_id' => $this->cart('shubo-it-by-cart'), 'increment_id' => 'shubo-it-other', 'store_id' => 1]);
        $this->cart('shubo-it-by-number');
        $this->resource->getConnection()->insert($orders, ['increment_id' => 'shubo-it-by-number', 'store_id' => 1]);

        $this->assertSame(['shubo-it-lost', 'shubo-it-open'], $this->due());
        $cart = $this->store->find($lost);
        $this->assertNotNull($cart);
        $this->assertSame([$this->now - 1060, $this->now - 1000], [$cart->openedAt, $cart->touchedAt]);
        $this->assertFalse($cart->open);
        $this->assertFalse($this->store->hasOrder($cart));
        // An order saved after the cart was read, by either.
        $connection = $this->resource->getConnection();
        $connection->insert($orders, ['quote_id' => $lost, 'increment_id' => 'shubo-it-late', 'store_id' => 1]);
        $this->assertTrue($this->store->hasOrder($cart));
        $connection->update($orders, ['quote_id' => null, 'increment_id' => 'shubo-it-lost'], ['increment_id = ?' => 'shubo-it-late']);
        $this->assertTrue($this->store->hasOrder($cart));
        $this->assertNull($this->store->find($lost));
    }

    public function testWhatWasFoundAndToldIsKeptAndEndsTheLooking(): void
    {
        $id = $this->cart('shubo-it-told');
        $cart = $this->store->find($id);
        $this->assertNotNull($cart);
        $this->store->found($cart, new LostPayment('pi_1', false, 100, 'USD', $this->now, false));
        $this->store->looked($cart, 0);
        $this->store->retryAt($cart, 1, $this->now + 60);
        $this->assertSame([], $this->due());
        $this->assertSame(['shubo-it-told'], $this->due(60));
        $this->store->shopTold($cart, $this->now);
        $again = $this->store->find($id);
        $this->assertSame(['pi_1', true, 1], [$again?->paymentId, $again?->shopTold, $again?->attempts]);
        $this->store->close($cart, 'told');
        $this->assertSame([], $this->due(60));
    }

    public function testACartTouchedAgainIsLookedAtAgain(): void
    {
        $id = $this->cart('shubo-it-again', active: true);
        $cart = $this->store->find($id);
        $this->assertNotNull($cart);
        $this->store->close($cart, 'none');
        $this->assertSame([], $this->due());
        $this->resource->getConnection()->update(
            $this->resource->getTableName('quote'),
            ['updated_at' => gmdate('Y-m-d H:i:s', $this->now - 950)],
            ['entity_id = ?' => $id]
        );
        $this->assertSame(['shubo-it-again'], $this->due());
    }

    public function testAGonePaymentIsRememberedWhenItsCartIsTouched(): void
    {
        $id = $this->cart('shubo-it-gone', active: true);
        $cart = $this->store->find($id);
        $this->assertNotNull($cart);
        $this->assertSame('', $cart->goneSaid);
        $this->store->goneIsSaid($cart, 'one');
        $this->store->close($cart, 'gone');
        $this->resource->getConnection()->update(
            $this->resource->getTableName('quote'),
            ['updated_at' => gmdate('Y-m-d H:i:s', $this->now - 950)],
            ['entity_id = ?' => $id]
        );
        $this->assertSame(['shubo-it-gone'], $this->due());
        $this->assertSame('one', $this->store->find($id)?->goneSaid);
    }

    public function testWhatFailedBeforeTheCartWasTouchedDoesNotCount(): void
    {
        $id = $this->cart('shubo-it-retried', active: true);
        $cart = $this->store->find($id);
        $this->assertNotNull($cart);
        $this->store->looked($cart, 5);
        $this->store->retryAt($cart, 9, $this->now + 3600);
        $again = $this->store->find($id);
        $this->assertSame([9, 5, true], [$again?->attempts, $again?->failedSearches, $again?->searchKeepsFailing()]);
        $this->assertSame([], $this->due());
        $this->resource->getConnection()->update(
            $this->resource->getTableName('quote'),
            ['updated_at' => gmdate('Y-m-d H:i:s', $this->now - 950)],
            ['entity_id = ?' => $id]
        );
        $again = $this->store->find($id);
        $this->assertSame([0, 0], [$again?->attempts, $again?->failedSearches]);
        // Nor does the wait.
        $this->assertSame(['shubo-it-retried'], $this->due());
        // The next look counts from 0, and does not bring the old attempts back.
        $this->assertNotNull($again);
        $this->store->looked($again, 1);
        $again = $this->store->find($id);
        $this->assertSame([0, 1], [$again?->attempts, $again?->failedSearches]);
    }

    public function testAGonePaymentCountsFromTheFirstLookThatFoundItGone(): void
    {
        $id = $this->cart('shubo-it-keys', active: true);
        $since = function (string $key, int $later) use ($id): ?int {
            $cart = $this->store->find($id);
            $this->assertNotNull($cart);
            $at = $this->store->goneSince($cart, $key, $this->now + $later);
            return $at === null ? null : $at - $this->now;
        };
        $this->assertNull($since('', 0));
        $this->assertSame(10, $since('one', 10));
        $this->resource->getConnection()->update(
            $this->resource->getTableName('quote'),
            ['updated_at' => gmdate('Y-m-d H:i:s', $this->now)],
            ['entity_id = ?' => $id]
        );
        $this->assertSame(10, $since('one', 500));
        // Another one, and one that was there again meanwhile, count anew.
        $this->assertSame(600, $since('one and two', 600));
        $this->assertNull($since('', 700));
        $this->assertSame(800, $since('one and two', 800));
    }

    public function testASettledCartCanBeLookedAtAgainAndKeepsWhatWasTold(): void
    {
        $id = $this->cart('shubo-it-reopened', active: true);
        $cart = $this->store->find($id);
        $this->assertNotNull($cart);
        $this->assertFalse($cart->settled);
        $this->store->found($cart, new LostPayment('pi_1', false, 100, 'USD', $this->now, false));
        $this->store->shopTold($cart, $this->now);
        $this->store->close($cart, 'told');
        $settled = $this->store->find($id);
        $this->assertTrue($settled?->settled);
        $this->assertSame([], $this->due());
        $this->store->lookAgain($settled);
        $this->assertSame(['shubo-it-reopened'], $this->due());
        $again = $this->store->find($id);
        $this->assertSame([false, true, true, 'pi_1'], [$again?->settled, $again?->told, $again?->shopTold, $again?->paymentId]);
    }

    public function testAnOrderedCartWhoseShopWasNeverToldStillEndsAsAnError(): void
    {
        $id = $this->cart('shubo-it-untold', active: true, age: 40 * 86400);
        $cart = $this->store->find($id);
        $this->assertNotNull($cart);
        $this->store->found($cart, new LostPayment('pi_1', false, 100, 'USD', $this->now - 40 * 86400, false));
        $this->resource->getConnection()->insert(
            $this->resource->getTableName('sales_order'),
            ['quote_id' => $id, 'increment_id' => 'shubo-it-untold', 'store_id' => 1]
        );
        $this->store->closeOrdered(500);
        $this->assertContains($id, $this->store->giveUp($this->now, 500));
    }

    public function testAnOldCartNeverSettledIsGivenUpOnce(): void
    {
        $id = $this->cart('shubo-it-old', age: 40 * 86400);
        $cart = $this->store->find($id);
        $this->assertNotNull($cart);
        $this->store->retryAt($cart, 9, $this->now);
        $this->assertContains($id, $this->store->giveUp($this->now, 500));
        $this->assertNotContains($id, $this->store->giveUp($this->now, 500));
    }

    public function testAnOutageOfTheSearchIsSaidOnceThoughTheCartThatSaidItIsOrdered(): void
    {
        $ids = array_map($this->cart(...), ['shubo-it-first', 'shubo-it-second']);
        // Stripe's search never answers, and each cart's own payment is unpaid.
        $stripe = $this->createStub(LostPaymentsInterface::class);
        $answers = true;
        $stripe->method('ofCart')->willReturnCallback(static function () use (&$answers): CartMoney {
            return $answers
                ? new CartMoney(searchAnswered: true)
                : new CartMoney(hasRow: true, searchError: new \RuntimeException('down'));
        });
        $module = $this->createStub(PaymentsInterface::class);
        $module->method('available')->willReturn(true);
        $notice = $this->createMock(ShopNoticeInterface::class);
        $notice->expects($this->exactly(2))->method('searchKeepsFailing');
        $job = new TellLostPayments($this->store, $stripe, $module, $this->createStub(LostPaymentMailInterface::class), $notice, new NullLogger());
        $job->run($this->now); // the search answers: no outage from before
        $looks = function (int $id) use ($job): void {
            $later = $this->now + 100_000;
            for ($n = 0; $n < 4; $n++) {
                $job->run($later += 4000);
            }
            $this->assertTrue($this->store->find($id)?->searchKeepsFailing());
        };
        $touch = fn (int $id) => $this->resource->getConnection()->update(
            $this->resource->getTableName('quote'),
            ['updated_at' => gmdate('Y-m-d H:i:s', $this->now + 1)],
            ['entity_id = ?' => $id]
        );

        $answers = false;
        $touch($ids[0]);
        $looks($ids[0]);
        $this->resource->getConnection()->insert(
            $this->resource->getTableName('sales_order'),
            ['quote_id' => $ids[0], 'increment_id' => 'shubo-it-other', 'store_id' => 1]
        );
        // The second cart meets the same outage after the first is ordered from: nothing more is said.
        $touch($ids[1]);
        $looks($ids[1]);

        // Answered once, then another outage: said once more.
        $answers = true;
        $job->run($this->now + 200_000);
        $third = $this->cart('shubo-it-third');
        $answers = false;
        $looks($third);
    }

    /** A closed cart with one line, as a failed placement leaves it. */
    private function paidCart(): CartWithoutOrder
    {
        $address = [
            'firstname' => 'Anna', 'lastname' => 'Berg', 'street' => '24 Harbour Street', 'city' => 'Portland',
            'postcode' => '97204', 'region_id' => 49, 'country_id' => 'US', 'telephone' => '+1 503 555 0142',
        ];
        /** @var Quote $quote */
        $quote = $this->om->create(QuoteFactory::class)->create();
        $quote->setStoreId(1)->setIsActive(true)->setCustomerIsGuest(true)->setCustomerEmail('anna.berg@example.com');
        $quote->addProduct($this->om->get(ProductRepositoryInterface::class)->get('simple'), 2);
        $quote->getBillingAddress()->addData($address);
        $quote->getShippingAddress()->addData($address);
        $quote->getShippingAddress()->setCollectShippingRates(true)->setShippingMethod('flatrate_flatrate');
        $quote->getPayment()->setMethod('checkmo');
        $quote->collectTotals();
        // As a cart rule leaves it, without a rule of the test's own.
        $quote->getShippingAddress()->setDiscountAmount(-3)->setDiscountDescription('WELCOME10')->setGrandTotal(27);
        $quote->setGrandTotal(27);
        $quote->setReservedOrderId('shubo-it-paid')->setIsActive(false);
        $this->om->get(CartRepositoryInterface::class)->save($quote);
        return new CartWithoutOrder((int) $quote->getId(), 'shubo-it-paid', 1);
    }

    /** @return array{string, string} the subject and the HTML */
    private function sent(): array
    {
        $message = $this->om->get(TransportBuilderMock::class)->getSentMessage();
        $this->assertNotNull($message);
        return [(string) $message->getSubject(), quoted_printable_decode((string) $message->getBody()->bodyToString())];
    }

    /**
     * @magentoDataFixture Magento/Catalog/_files/product_simple.php
     * @magentoConfigFixture current_store trans_email/ident_sales/email sales@shop.test
     */
    public function testTheTwoEmailsSayWhatHappened(): void
    {
        $cart = $this->paidCart();
        $mail = $this->om->create(LostPaymentMail::class);
        $mail->toShop($cart, new LostPayment('pi_shown', false, 2700, 'USD', $this->now, false));
        [$subject, $html] = $this->sent();
        $this->assertStringContainsString('A payment without an order: $27.00', $subject);
        foreach (['A payment has no order.', 'A card was charged,', 'test/payments/pi_shown', 'Simple Product', 'Qty 2', 'Subtotal', '$20.00', 'Discount', 'WELCOME10', '-$3.00', 'Shipping', '$10.00', '$27.00', 'anna.berg@example.com', '24 Harbour Street', 'refund the payment in Stripe'] as $text) {
            $this->assertStringContainsString($text, $html);
        }
        $this->assertStringNotContainsString('{{', $html);
        $this->assertStringNotContainsString('>Tax<', $html);

        $mail->toShopper($cart, new LostPayment('pi_hidden', true, 2000, 'USD', $this->now, false));
        [$subject, $html] = $this->sent();
        $this->assertStringContainsString('no order was placed', $subject);
        foreach (['We reserved your payment, but no order was placed.', 'Please do not pay again.', 'Simple Product', '$20.00'] as $text) {
            $this->assertStringContainsString($text, $html);
        }
        $this->assertStringNotContainsString('pi_hidden', $html);
        $this->assertStringNotContainsString('dashboard.stripe.com', $html);
        $this->assertStringNotContainsString('{{', $html);
    }

    /**
     * @magentoConfigFixture current_store trans_email/ident_sales/email sales@example.com
     */
    public function testStockMagentosAddressIsNoShops(): void
    {
        $this->expectException(ShopNotReachable::class);
        $this->om->create(LostPaymentMail::class)
            ->toShop(new CartWithoutOrder(1, 'shubo-it-none', 1), new LostPayment('pi', false, 1, 'USD', $this->now, false));
    }

    /**
     * @magentoConfigFixture current_store trans_email/ident_sales/email sales@shop.test
     * @magentoConfigFixture current_store system/smtp/disable 1
     */
    public function testAShopWhoseEmailsAreOffIsNotCalledTold(): void
    {
        $this->expectException(ShopNotReachable::class);
        $this->om->create(LostPaymentMail::class)
            ->toShop(new CartWithoutOrder(1, 'shubo-it-none', 1), new LostPayment('pi', false, 1, 'USD', $this->now, false));
    }
}
