<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration\Support;

use Magento\Authorization\Model\ResourceModel\Rules as RulesResource;
use Magento\Authorization\Model\RulesFactory;
use Magento\Authorization\Test\Fixture\Role as RoleFixture;
use Magento\Cms\Model\Block;
use Magento\Cms\Model\Page;
use Magento\Cms\Test\Fixture\Block as BlockFixture;
use Magento\Cms\Test\Fixture\Page as PageFixture;
use Magento\Framework\Acl\Builder as AclBuilder;
use Magento\Framework\Acl\Data\CacheInterface as AclDataCache;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\ObjectManagerInterface;
use Magento\TestFramework\Helper\Bootstrap;
use Magento\User\Model\User;
use Magento\User\Model\UserFactory;
use Magento\User\Test\Fixture\User as UserFixture;

/**
 * Admin users with chosen permissions, CMS pages and blocks, and trees, for the integration tests. Everything is
 * created in the test's database transaction.
 */
final class ContentFixtures
{
    /** Every resource of this module, for an admin who may do everything. */
    public const ALL = [
        'Shubo_Content::page_edit', 'Shubo_Content::page_publish', 'Shubo_Content::page_restore',
        'Shubo_Content::block_edit', 'Shubo_Content::block_publish', 'Shubo_Content::block_restore',
    ];

    private ObjectManagerInterface $om;

    public function __construct()
    {
        $this->om = Bootstrap::getObjectManager();
    }

    /**
     * An admin user whose role allows exactly these ACL resources (and denies every other).
     *
     * @param string[] $resources
     */
    public function admin(array $resources, bool $active = true): User
    {
        $role = $this->om->get(RoleFixture::class)->apply(['resources' => $resources ?: ['Magento_Backend::dashboard']]);
        $created = $this->om->get(UserFixture::class)->apply(['role_id' => $role->getId(), 'is_active' => (int) $active]);
        $user = $this->reload($created->getId());
        $this->resetAcl();
        return $user;
    }

    /**
     * Replaces the role's resources, as saving it in admin does; the next ACL check sees the change.
     *
     * @param string[] $resources
     */
    public function setResources(User $user, array $resources): User
    {
        $this->om->get(RulesFactory::class)->create()
            ->setRoleId($user->getRole()->getId())
            ->setResources($resources)
            ->saveRel();
        $this->resetAcl();
        return $this->reload($user->getId());
    }

    /**
     * Removes the role's rules for this module's resources, as for a role saved before the module was installed:
     * the ACL then answers from the parent resources.
     */
    public function forgetModuleRules(User $user): void
    {
        $resource = $this->om->get(ResourceConnection::class);
        $resource->getConnection()->delete($resource->getTableName('authorization_rule'), [
            'role_id = ?' => (int) $user->getRole()->getId(),
            'resource_id LIKE ?' => 'Shubo\_Content::%',
        ]);
        $this->resetAcl();
    }

    /**
     * What a new request would see: the ACL is built again from the database.
     */
    public function resetAcl(): void
    {
        $this->om->get(AclDataCache::class)->clean();
        $this->om->get(AclBuilder::class)->resetRuntimeAcl();
    }

    /**
     * @param array<string, mixed> $data fields other than the fixture's defaults
     */
    public function page(array $data = []): Page
    {
        $page = $this->om->get(PageFixture::class)->apply($data);
        return $this->om->create(Page::class)->load($page->getId());
    }

    public function block(): Block
    {
        $block = $this->om->get(BlockFixture::class)->apply([]);
        return $this->om->create(Block::class)->load($block->getId());
    }

    /**
     * A valid tree with one Hero block per title.
     */
    public static function tree(string ...$titles): string
    {
        $content = [];
        foreach ($titles as $i => $title) {
            $content[] = ['type' => 'Hero', 'props' => ['id' => 'Hero-' . $i, 'title' => $title]];
        }
        return json_encode(['root' => ['props' => new \stdClass()], 'content' => $content], JSON_THROW_ON_ERROR);
    }

    private function reload(int|string $id): User
    {
        return $this->om->get(UserFactory::class)->create()->load($id);
    }
}
