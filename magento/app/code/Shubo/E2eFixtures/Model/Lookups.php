<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Catalog\Api\ProductAttributeRepositoryInterface;
use Magento\Catalog\Model\Product;
use Magento\Eav\Model\Config as EavConfig;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Exception\NoSuchEntityException;

/**
 * The demo catalogue's attribute sets and options, which the fixtures reuse (spec 08, section 7.6).
 */
class Lookups
{
    private const MISSING = 'The demo catalogue\'s attributes are missing (%1). Run bin/magento '
        . 'shubo:sample-catalog:install --only=attributes first.';

    /** @var array<string, int>|null */
    private ?array $sets = null;

    /** @var array<string, array<string, int>> */
    private array $options = [];

    /** @var array<string, int> */
    private array $attributeIds = [];

    public function __construct(
        private readonly ResourceConnection $resource,
        private readonly EavConfig $eavConfig,
        private readonly ProductAttributeRepositoryInterface $attributeRepository
    ) {
    }

    /**
     * Fails before anything is written when a set or option the fixtures use does not exist.
     */
    public function check(): void
    {
        foreach (Definition::products() as $d) {
            $this->setId($d['set']);
            foreach ($d['attributes'] as $code => $label) {
                $this->optionId($code, $label);
            }
            foreach ($d['axes'] ?? [] as $code => $labels) {
                foreach ($labels as $label) {
                    $this->optionId($code, $label);
                }
            }
        }
    }

    public function setId(string $name): int
    {
        if ($this->sets === null) {
            $typeId = (int) $this->eavConfig->getEntityType(Product::ENTITY)->getId();
            $connection = $this->resource->getConnection();
            $this->sets = array_map('intval', $connection->fetchPairs($connection->select()
                ->from($this->resource->getTableName('eav_attribute_set'), ['attribute_set_name', 'attribute_set_id'])
                ->where('entity_type_id = ?', $typeId)));
        }
        if (!isset($this->sets[$name])) {
            throw new LocalizedException(__(self::MISSING, "attribute set $name"));
        }
        return $this->sets[$name];
    }

    public function optionId(string $code, string $label): int
    {
        $this->load($code);
        if (!isset($this->options[$code][$label])) {
            throw new LocalizedException(__(self::MISSING, "option '$label' of $code"));
        }
        return $this->options[$code][$label];
    }

    public function attributeId(string $code): int
    {
        $this->load($code);
        return $this->attributeIds[$code];
    }

    public function taxClassId(): int
    {
        $connection = $this->resource->getConnection();
        $id = $connection->fetchOne($connection->select()
            ->from($this->resource->getTableName('tax_class'), ['class_id'])
            ->where('class_type = ?', 'PRODUCT')
            ->where('class_name IN (?)', ['Standard', 'Taxable Goods'])
            ->order(new \Zend_Db_Expr("class_name = 'Standard' DESC"))
            ->limit(1));
        return $id === false ? 2 : (int) $id;
    }

    private function load(string $code): void
    {
        if (isset($this->options[$code])) {
            return;
        }
        try {
            $attribute = $this->attributeRepository->get($code);
        } catch (NoSuchEntityException) {
            throw new LocalizedException(__(self::MISSING, "attribute $code"));
        }
        $this->attributeIds[$code] = (int) $attribute->getAttributeId();
        $this->options[$code] = [];
        foreach ($attribute->getOptions() ?? [] as $option) {
            $value = (string) $option->getValue();
            if ($value !== '') {
                $this->options[$code][(string) $option->getLabel()] = (int) $value;
            }
        }
    }
}
