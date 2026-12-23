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
use Shubo\StripeCompanion\Model\ClosedCart;
use Shubo\StripeCompanion\Model\LostPayment;
use Shubo\StripeCompanion\Model\LostPaymentMail;
use Shubo\StripeCompanion\Model\LostPaymentStore;
use Shubo\StripeCompanion\Model\ShopNotReachable;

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
            array_map(static fn (ClosedCart $cart): string => $cart->orderNumber, $this->store->due($this->now + $later, 500)),
            static fn (string $number): bool => str_starts_with($number, 'shubo-it-')
        ));
    }

    public function testOnlyClosedCardCartsWithoutAnyOrderAreDue(): void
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

        $this->assertSame(['shubo-it-lost'], $this->due());
        $cart = $this->store->find($lost);
        $this->assertNotNull($cart);
        $this->assertSame([$this->now - 1060, $this->now - 1000], [$cart->openedAt, $cart->closedAt]);
        $this->assertFalse($this->store->hasOrder($cart));
    }

    public function testWhatWasFoundAndToldIsKeptAndEndsTheLooking(): void
    {
        $id = $this->cart('shubo-it-told');
        $cart = $this->store->find($id);
        $this->assertNotNull($cart);
        $this->store->found($cart, new LostPayment('pi_1', false, 100, 'USD', $this->now, false));
        $this->store->retryAt($cart, 1, $this->now + 60);
        $this->assertSame([], $this->due());
        $this->assertSame(['shubo-it-told'], $this->due(60));
        $this->store->shopTold($cart, $this->now);
        $again = $this->store->find($id);
        $this->assertSame(['pi_1', true, 1], [$again?->paymentId, $again?->shopTold, $again?->attempts]);
        $this->store->close($cart, 'told');
        $this->assertSame([], $this->due(60));
    }

    /** A closed cart with one line, as a failed placement leaves it. */
    private function paidCart(): ClosedCart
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
        $quote->getPayment()->setMethod('checkmo');
        $quote->collectTotals();
        $quote->setReservedOrderId('shubo-it-paid')->setIsActive(false);
        $this->om->get(CartRepositoryInterface::class)->save($quote);
        return new ClosedCart((int) $quote->getId(), 'shubo-it-paid', 1);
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
        $mail->toShop($cart, new LostPayment('pi_shown', false, 2000, 'USD', $this->now, false));
        [$subject, $html] = $this->sent();
        $this->assertStringContainsString('A payment without an order: $20.00', $subject);
        foreach (['A payment has no order.', 'A card was charged,', 'test/payments/pi_shown', 'Simple Product', 'Qty 2', 'anna.berg@example.com', '24 Harbour Street', 'refund the payment in Stripe'] as $text) {
            $this->assertStringContainsString($text, $html);
        }
        $this->assertStringNotContainsString('{{', $html);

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
    public function testAShopWithoutAnAddressOfItsOwnIsNotTold(): void
    {
        $this->expectException(ShopNotReachable::class);
        $this->om->create(LostPaymentMail::class)
            ->toShop(new ClosedCart(1, 'shubo-it-none', 1), new LostPayment('pi', false, 1, 'USD', $this->now, false));
    }
}
