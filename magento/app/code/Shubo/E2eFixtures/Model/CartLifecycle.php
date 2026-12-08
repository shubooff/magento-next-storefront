<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Authorization\Model\UserContextInterface;
use Magento\Customer\Api\CustomerRepositoryInterface;
use Magento\Framework\Exception\InputException;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Integration\Api\UserTokenRevokerInterface;
use Magento\Integration\Model\CustomUserContext;
use Magento\Quote\Api\CartRepositoryInterface;
use Magento\Quote\Model\MaskedQuoteIdToQuoteIdInterface;
use Magento\Store\Model\StoreManagerInterface;

/**
 * What the cart lifecycle's browser tests do to Magento behind the storefront's back (P5-3, spec 05 checks 5 and 6):
 * end a customer's session, and delete a cart. Only test customers (an address `e2e-…@example.com`, as the fixture
 * customers and the customers the tests register have) and never a board cart (CartFixtures::CARTS), whose masked IDs
 * the recordings and the design tests rely on.
 */
class CartLifecycle
{
    public function __construct(
        private readonly CustomerRepositoryInterface $customerRepository,
        private readonly StoreManagerInterface $storeManager,
        private readonly UserTokenRevokerInterface $tokenRevoker,
        private readonly MaskedQuoteIdToQuoteIdInterface $maskedQuoteIds,
        private readonly CartRepositoryInterface $cartRepository
    ) {
    }

    /** A test customer's address: what the fixtures and the browser tests create, and nothing else. */
    public static function isTestAddress(string $email): bool
    {
        return preg_match('/^e2e-[a-z0-9._+-]+@example\.com$/i', $email) === 1;
    }

    /**
     * Ends every session of a test customer: each customer token issued so far is refused from now on, as
     * `revokeCustomerToken` does, which is what Magento answers for a token past its expiry too (HTTP 401).
     *
     * @throws NoSuchEntityException for an address that is not a test customer's, or has no account
     */
    public function expireTokens(string $email): void
    {
        if (!self::isTestAddress($email)) {
            throw new NoSuchEntityException(__('Not a test customer.'));
        }
        $websiteId = (int) $this->storeManager->getStore('default')->getWebsiteId();
        $customer = $this->customerRepository->get($email, $websiteId);
        $this->tokenRevoker->revokeFor(
            new CustomUserContext((int) $customer->getId(), UserContextInterface::USER_TYPE_CUSTOMER)
        );
    }

    /**
     * Deletes the cart with that masked ID, as Magento's quote cleanup or an order placed elsewhere leaves it: a guest
     * cart, or a test customer's. Answers whether there was one.
     *
     * @throws InputException for a board cart, or another customer's cart
     */
    public function deleteCart(string $maskedId): bool
    {
        if (array_key_exists($maskedId, CartFixtures::CARTS)) {
            throw new InputException(__('The board carts are reset with carts/reset, not deleted.'));
        }
        try {
            $quoteId = $this->maskedQuoteIds->execute($maskedId);
            $quote = $this->cartRepository->get($quoteId);
        } catch (NoSuchEntityException) {
            return false;
        }
        $customerId = (int) $quote->getCustomerId();
        if ($customerId !== 0
            && !self::isTestAddress((string) $this->customerRepository->getById($customerId)->getEmail())) {
            throw new InputException(__('Only a guest cart or a test customer\'s cart can be deleted.'));
        }
        $this->cartRepository->delete($quote);
        return true;
    }
}
