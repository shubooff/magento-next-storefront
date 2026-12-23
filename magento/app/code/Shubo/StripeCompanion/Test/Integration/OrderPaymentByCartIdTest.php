<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Test\Integration;

use Laminas\Http\Headers;
use Magento\Framework\App\Request\Http;
use Magento\Framework\GraphQl\Schema\Type\TypeRegistry;
use Magento\Framework\ObjectManagerInterface;
use Magento\GraphQl\Controller\GraphQl;
use Magento\Quote\Api\CartRepositoryInterface;
use Magento\Quote\Model\Quote;
use Magento\Quote\Model\QuoteFactory;
use Magento\Quote\Model\QuoteIdMaskFactory;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;

/**
 * `orderPaymentByCartId` through Magento's GraphQL controller: the schema and resolver wired, a cart with no order
 * answers NO_PAYMENT, and an unknown ID is refused as `orderByCartId` refuses it. The answers with a card order are
 * the unit tests' and the payment provider's check's.
 *
 * @magentoAppArea graphql
 * @magentoDbIsolation enabled
 */
class OrderPaymentByCartIdTest extends TestCase
{
    private ObjectManagerInterface $om;

    protected function setUp(): void
    {
        $this->om = Bootstrap::getObjectManager();
    }

    private function guestCart(bool $active): string
    {
        /** @var Quote $quote */
        $quote = $this->om->create(QuoteFactory::class)->create();
        $quote->setStoreId(1);
        $quote->setIsActive($active);
        $this->om->get(CartRepositoryInterface::class)->save($quote);
        $mask = $this->om->create(QuoteIdMaskFactory::class)->create();
        $mask->setQuoteId((int) $quote->getId());
        $mask->save();
        return (string) $mask->getMaskedId();
    }

    /**
     * @return array{data?: array<string, mixed>, errors?: list<array<string, mixed>>}
     */
    private function ask(string $cartId): array
    {
        $this->om->get(TypeRegistry::class)->_resetState();
        $request = $this->om->create(Http::class);
        $request->setPathInfo('/graphql');
        $request->setMethod('POST');
        $request->setContent(json_encode([
            'query' => 'query Order($cartId: String!) { orderPaymentByCartId(cart_id: $cartId) { status order_number grand_total { value currency } billing_country shop_told client_secret } }',
            'variables' => ['cartId' => $cartId],
        ], JSON_THROW_ON_ERROR));
        $request->setHeaders($this->om->create(Headers::class)->addHeaders(['Content-Type' => 'application/json']));
        $response = $this->om->create(GraphQl::class)->dispatch($request);
        return json_decode((string) $response->getContent(), true, flags: JSON_THROW_ON_ERROR);
    }

    public function testACartWithoutAnOrderHasNoPayment(): void
    {
        foreach ([true, false] as $active) {
            $output = $this->ask($this->guestCart($active));
            $this->assertSame(
                ['status' => 'NO_PAYMENT', 'order_number' => null, 'grand_total' => null, 'billing_country' => null, 'shop_told' => null, 'client_secret' => null],
                $output['data']['orderPaymentByCartId'] ?? null,
                json_encode($output)
            );
        }
    }

    public function testAnUnknownCartIsRefused(): void
    {
        $output = $this->ask('shubo-it-unknown-cart-' . bin2hex(random_bytes(4)));
        $this->assertSame('graphql-no-such-entity', $output['errors'][0]['extensions']['category'] ?? null, json_encode($output));
    }
}
