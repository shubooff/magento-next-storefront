<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Catalog\Api\ProductRepositoryInterface;
use Magento\Customer\Api\AccountManagementInterface;
use Magento\Customer\Api\CustomerRepositoryInterface;
use Magento\Customer\Api\Data\CustomerInterfaceFactory;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\DataObject;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\FlagManager;
use Magento\Framework\Math\Random;
use Magento\Integration\Api\UserTokenIssuerInterface;
use Magento\Integration\Model\CustomUserContext;
use Magento\Integration\Model\UserToken\UserTokenParametersFactory;
use Magento\Authorization\Model\UserContextInterface;
use Magento\Quote\Api\CartRepositoryInterface;
use Magento\Quote\Model\Quote;
use Magento\Quote\Model\QuoteFactory;
use Magento\SalesRule\Api\Data\RuleInterface;
use Magento\SalesRule\Api\Data\RuleInterfaceFactory;
use Magento\SalesRule\Api\RuleRepositoryInterface;
use Magento\SalesRule\Model\ResourceModel\Rule\CollectionFactory as RuleCollectionFactory;
use Magento\SalesRule\Model\Rule;
use Magento\Store\Model\StoreManagerInterface;

/**
 * The cart fixtures (P5-1, spec 05 section 6): two customers, a coupon of the fixtures' own, and the guest carts the
 * Cart boards show (spec 11), each under a fixed masked ID so a test's cart cookie can name it and the fixture origin's
 * recordings stay the same from run to run. The boards draw the demo catalogue's products and its coupon WELCOME10,
 * so the board carts hold them (and the empty carts the product types are added to, P5-8); their line that needs attention is the fixtures' E2E-LOWSTOCK, two in a cart where
 * one is in stock (the demo's socks have plenty, and the fixtures never change the demo's stock).
 */
class CartFixtures
{
    /** E-mail address => first and last name. Their passwords are random: tests get a token from the control route. */
    public const CUSTOMERS = [
        'e2e-customer-1@example.com' => ['E2E', 'Customer One'],
        'e2e-customer-2@example.com' => ['E2E', 'Customer Two'],
    ];

    public const COUPON = 'E2E10';

    /** The flag holding what each board cart held when it was last written. */
    private const FLAG = 'shubo_e2e_fixtures_carts';
    public const COUPON_RULE = 'E2E fixtures: 10 % off';

    /**
     * Masked cart ID => lines (SKU, the configurable's choice, quantity) in the order the shop lists them (newest
     * first, so inserted last to first) and the coupon. A quantity is written as it is, past the stock if need be, as a
     * cart looks after stock fell below what it holds.
     *
     * @var array<string, array{lines: list<array{sku: string, options?: array<string, string>, qty: int}>, coupon: ?string}>
     */
    public const CARTS = [
        // "Cart page · desktop · a line needs attention": a coupon applied, the third line over stock.
        'e2e-board-cart' => ['lines' => self::BOARD_LINES, 'coupon' => 'WELCOME10'],
        // "Cart page · mobile · coupon error": the same lines without a coupon.
        'e2e-board-cart-nocoupon' => ['lines' => self::BOARD_LINES, 'coupon' => null],
        // "Cart drawer · mobile · updating, line error": the Linen Wrap Dress is added to this one,
        // then the skirt's quantity is raised while the change is on its way.
        'e2e-board-updating' => [
            'lines' => [
                ['sku' => 'W-SKT-04', 'options' => ['color' => 'Charcoal', 'size' => 'M'], 'qty' => 1],
                ['sku' => 'E2E-LOWSTOCK', 'qty' => 2],
            ],
            'coupon' => 'WELCOME10',
        ],
        // "Cart drawer": the Linen Wrap Dress is added to this one on the product page.
        'e2e-board-drawer' => [
            'lines' => [
                ['sku' => 'W-SKT-04', 'options' => ['color' => 'Charcoal', 'size' => 'M'], 'qty' => 1],
                ['sku' => 'ACC-SCK-01', 'qty' => 2],
            ],
            'coupon' => 'WELCOME10',
        ],
        // The empty carts the fixture-origin tests add each product type to (P5-8), and E2E-CUSTOM with
        // its custom options (P5-10): one each, so a recording of an add answers the same cart from run
        // to run.
        'e2e-cart-virtual' => ['lines' => [], 'coupon' => null],
        'e2e-cart-download' => ['lines' => [], 'coupon' => null],
        'e2e-cart-grouped' => ['lines' => [], 'coupon' => null],
        'e2e-cart-bundle' => ['lines' => [], 'coupon' => null],
        'e2e-cart-custom' => ['lines' => [], 'coupon' => null],
    ];

    private const BOARD_LINES = [
        ['sku' => 'W-DRS-01', 'options' => ['color' => 'Olive', 'size' => 'S'], 'qty' => 1],
        ['sku' => 'W-SKT-04', 'options' => ['color' => 'Charcoal', 'size' => 'M'], 'qty' => 1],
        ['sku' => 'E2E-LOWSTOCK', 'qty' => 2],
    ];

    public function __construct(
        private readonly ResourceConnection $resource,
        private readonly StoreManagerInterface $storeManager,
        private readonly CustomerRepositoryInterface $customerRepository,
        private readonly CustomerInterfaceFactory $customerFactory,
        private readonly AccountManagementInterface $accountManagement,
        private readonly Random $random,
        private readonly RuleRepositoryInterface $ruleRepository,
        private readonly RuleInterfaceFactory $ruleFactory,
        private readonly RuleCollectionFactory $ruleCollectionFactory,
        private readonly QuoteFactory $quoteFactory,
        private readonly CartRepositoryInterface $cartRepository,
        private readonly ProductRepositoryInterface $productRepository,
        private readonly Lookups $lookups,
        private readonly UserTokenIssuerInterface $tokenIssuer,
        private readonly UserTokenParametersFactory $tokenParametersFactory,
        private readonly FlagManager $flagManager
    ) {
    }

    /**
     * @param array<string, array<string, int>> $counts
     * @return array<string, array<string, int>>
     */
    public function install(array $counts): array
    {
        foreach (array_keys(self::CUSTOMERS) as $email) {
            $outcome = $this->customer($email);
            $counts['customer'][$outcome] = ($counts['customer'][$outcome] ?? 0) + 1;
        }
        $outcome = $this->coupon();
        $counts['coupon'][$outcome] = ($counts['coupon'][$outcome] ?? 0) + 1;
        foreach (array_keys(self::CARTS) as $masked) {
            $outcome = $this->cart($masked, false);
            $counts['cart'][$outcome] = ($counts['cart'][$outcome] ?? 0) + 1;
        }
        return $counts;
    }

    /**
     * Writes each board cart again as its definition says, under its masked ID (a test that changed one, or Magento's
     * quote cleanup, leaves it otherwise). A cart whose products are missing (a database without the demo catalogue)
     * is left out. `$only` names the carts to write (none for all); an ID that is not a board cart is refused, so a
     * typo never passes as a reset.
     *
     * @param string[] $only
     * @return string[] the masked IDs written
     */
    public function resetCarts(array $only = []): array
    {
        $unknown = array_diff($only, array_keys(self::CARTS));
        if ($unknown !== []) {
            throw new LocalizedException(__('Not a board cart: %1', implode(', ', $unknown)));
        }
        $written = [];
        foreach ($only === [] ? array_keys(self::CARTS) : array_values(array_unique($only)) as $masked) {
            if ($this->cart($masked, true) !== 'missing') {
                $written[] = $masked;
            }
        }
        return $written;
    }

    /**
     * One board cart: written when `$force`, or when it is missing, inactive or no longer what was last written
     * (its lines, quantities and coupon). Answers created, updated, unchanged, reset or missing (its products are
     * not in this database).
     */
    private function cart(string $masked, bool $force): string
    {
        $definition = self::CARTS[$masked];
        $connection = $this->resource->getConnection();
        $maskTable = $this->resource->getTableName('quote_id_mask');
        $store = $this->storeManager->getStore('default');
        $products = [];
        foreach ($definition['lines'] as $line) {
            try {
                $products[$line['sku']] = $this->productRepository->get($line['sku'], false, (int) $store->getId(), true);
            } catch (NoSuchEntityException) {
                return 'missing';
            }
        }
        $old = $connection->fetchOne(
            $connection->select()->from($maskTable, ['quote_id'])->where('masked_id = ?', $masked)
        );
        $signatures = (array) ($this->flagManager->getFlagData(self::FLAG) ?? []);
        if (!$force && $old !== false
            && ($signatures[$masked] ?? null) === $this->signature((int) $old)) {
            return 'unchanged';
        }
        if ($old !== false) {
            $connection->delete($this->resource->getTableName('quote'), ['entity_id = ?' => (int) $old]);
            $connection->delete($maskTable, ['masked_id = ?' => $masked]);
        }
        /** @var Quote $quote */
        $quote = $this->quoteFactory->create();
        $quote->setStore($store);
        $quote->setStoreId((int) $store->getId());
        $quote->setIsActive(true);
        $quote->setCustomerIsGuest(true);
        $over = [];
        foreach (array_reverse($definition['lines']) as $line) {
            $request = ['qty' => 1];
            if (isset($line['options'])) {
                $request['super_attribute'] = [];
                foreach ($line['options'] as $code => $label) {
                    $request['super_attribute'][$this->lookups->attributeId($code)] = $this->lookups->optionId($code, $label);
                }
            }
            $item = $quote->addProduct($products[$line['sku']], new DataObject($request));
            if (is_string($item)) {
                throw new LocalizedException(__('Cart fixture %1: %2', $masked, $item));
            }
            $over[] = [$item, $line['qty']];
        }
        // Quantities after every line is in, written as they are, past the stock if need be.
        foreach ($over as [$item, $qty]) {
            $item->setQty($qty);
        }
        if ($definition['coupon'] !== null) {
            $quote->setCouponCode($definition['coupon']);
        }
        $quote->collectTotals();
        $this->cartRepository->save($quote);
        $connection->insert($maskTable, ['quote_id' => (int) $quote->getId(), 'masked_id' => $masked]);
        $signatures[$masked] = $this->signature((int) $quote->getId());
        $this->flagManager->saveFlag(self::FLAG, $signatures);
        if ($force) {
            return 'reset';
        }
        return $old === false ? 'created' : 'updated';
    }

    /** What a cart holds, read from the database: whether it is active, its lines and quantities, its coupon. */
    private function signature(int $quoteId): string
    {
        $connection = $this->resource->getConnection();
        $quote = $connection->fetchRow($connection->select()
            ->from($this->resource->getTableName('quote'), ['is_active', 'coupon_code'])
            ->where('entity_id = ?', $quoteId));
        $items = $connection->fetchAll($connection->select()
            ->from($this->resource->getTableName('quote_item'), ['sku', 'qty'])
            ->where('quote_id = ?', $quoteId)
            ->where('parent_item_id IS NULL')
            ->order('item_id'));
        return hash('sha256', (string) json_encode([$quote, $items]));
    }

    /**
     * A customer token for a fixture customer, as `generateCustomerToken` makes one, without a password.
     */
    public function customerToken(string $email): string
    {
        if (!isset(self::CUSTOMERS[$email])) {
            throw new NoSuchEntityException(__('Not a fixture customer.'));
        }
        $customer = $this->customerRepository->get($email, (int) $this->storeManager->getStore('default')->getWebsiteId());
        $context = new CustomUserContext((int) $customer->getId(), UserContextInterface::USER_TYPE_CUSTOMER);
        return $this->tokenIssuer->create($context, $this->tokenParametersFactory->create());
    }

    /**
     * @return string[] the e-mail addresses of the fixture customers
     */
    public function remove(): array
    {
        $removed = [];
        $websiteId = (int) $this->storeManager->getStore('default')->getWebsiteId();
        foreach (array_keys(self::CUSTOMERS) as $email) {
            try {
                $this->customerRepository->delete($this->customerRepository->get($email, $websiteId));
                $removed[] = $email;
            } catch (NoSuchEntityException) {
                // Not installed.
            }
        }
        foreach ($this->rules() as $rule) {
            $this->ruleRepository->deleteById((int) $rule->getId());
        }
        $connection = $this->resource->getConnection();
        $maskTable = $this->resource->getTableName('quote_id_mask');
        $ids = $connection->fetchCol(
            $connection->select()->from($maskTable, ['quote_id'])->where('masked_id IN (?)', array_keys(self::CARTS))
        );
        if ($ids !== []) {
            $connection->delete($this->resource->getTableName('quote'), ['entity_id IN (?)' => $ids]);
            $connection->delete($maskTable, ['masked_id IN (?)' => array_keys(self::CARTS)]);
        }
        $this->flagManager->deleteFlag(self::FLAG);
        return $removed;
    }

    private function customer(string $email): string
    {
        $store = $this->storeManager->getStore('default');
        [$first, $last] = self::CUSTOMERS[$email];
        try {
            $existing = $this->customerRepository->get($email, (int) $store->getWebsiteId());
            if ($existing->getFirstname() === $first && $existing->getLastname() === $last) {
                return 'unchanged';
            }
            $existing->setFirstname($first)->setLastname($last);
            $this->customerRepository->save($existing);
            return 'updated';
        } catch (NoSuchEntityException) {
            // Created below.
        }
        $customer = $this->customerFactory->create()
            ->setEmail($email)
            ->setFirstname($first)
            ->setLastname($last)
            ->setWebsiteId((int) $store->getWebsiteId())
            ->setStoreId((int) $store->getId())
            ->setGroupId(1);
        $this->accountManagement->createAccount($customer, $this->random->getRandomString(24) . 'aA1!');
        return 'created';
    }

    private function coupon(): string
    {
        $websiteId = (int) $this->storeManager->getStore('default')->getWebsiteId();
        $existing = $this->rules();
        $rule = $existing === [] ? $this->ruleFactory->create() : $this->ruleRepository->getById((int) $existing[0]->getId());
        $wanted = [
            'name' => self::COUPON_RULE,
            'active' => true,
            'website' => [$websiteId],
            'groups' => [0, 1, 2, 3],
            'action' => RuleInterface::DISCOUNT_ACTION_BY_PERCENT,
            'amount' => 10.0,
        ];
        if ($existing !== []
            && $rule->getIsActive()
            && array_map('intval', $rule->getWebsiteIds()) === $wanted['website']
            && array_map('intval', $rule->getCustomerGroupIds()) === $wanted['groups']
            && $rule->getSimpleAction() === $wanted['action']
            && abs((float) $rule->getDiscountAmount() - $wanted['amount']) < 0.001
            && $this->couponCodeOf((int) $rule->getRuleId()) === self::COUPON) {
            return 'unchanged';
        }
        $rule->setName($wanted['name'])
            ->setIsActive(true)
            ->setWebsiteIds($wanted['website'])
            ->setCustomerGroupIds($wanted['groups'])
            ->setSimpleAction($wanted['action'])
            ->setDiscountAmount($wanted['amount'])
            ->setStopRulesProcessing(false)
            ->setCouponType(RuleInterface::COUPON_TYPE_SPECIFIC_COUPON)
            ->setUsesPerCustomer(0)
            ->setUsesPerCoupon(0)
            ->setUseAutoGeneration(false);
        $saved = $this->ruleRepository->save($rule);
        $connection = $this->resource->getConnection();
        $table = $this->resource->getTableName('salesrule_coupon');
        $connection->delete($table, ['rule_id = ?' => (int) $saved->getRuleId()]);
        $connection->insert($table, [
            'rule_id' => (int) $saved->getRuleId(),
            'code' => self::COUPON,
            'usage_limit' => null,
            'usage_per_customer' => null,
            'times_used' => 0,
            'is_primary' => 1,
            'type' => 0,
        ]);
        return $existing === [] ? 'created' : 'updated';
    }

    /**
     * @return Rule[]
     */
    private function rules(): array
    {
        return array_values($this->ruleCollectionFactory->create()
            ->addFieldToFilter('name', self::COUPON_RULE)
            ->getItems());
    }

    private function couponCodeOf(int $ruleId): ?string
    {
        $connection = $this->resource->getConnection();
        $code = $connection->fetchOne($connection->select()
            ->from($this->resource->getTableName('salesrule_coupon'), ['code'])
            ->where('rule_id = ?', $ruleId)
            ->where('is_primary = 1'));
        return $code === false ? null : (string) $code;
    }
}
