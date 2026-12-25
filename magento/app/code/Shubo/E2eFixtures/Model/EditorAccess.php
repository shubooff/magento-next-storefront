<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Authorization\Model\Acl\Role\Group as RoleGroup;
use Magento\Authorization\Model\ResourceModel\Role\CollectionFactory as RoleCollectionFactory;
use Magento\Authorization\Model\Role;
use Magento\Authorization\Model\RoleFactory;
use Magento\Authorization\Model\RulesFactory;
use Magento\Authorization\Model\UserContextInterface;
use Magento\Cms\Model\Page;
use Magento\Cms\Model\PageFactory;
use Magento\Cms\Model\ResourceModel\Page as PageResource;
use Magento\Framework\Exception\InputException;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Store\Model\Store;
use Magento\User\Model\ResourceModel\User as UserResource;
use Magento\User\Model\User;
use Magento\User\Model\UserFactory;

/**
 * What the editor's browser tests write to, and only that (spec 04, section 11; P3-8): CMS pages named
 * `e2e-editor-<name>`, made and removed by the test that uses them, and one restricted admin, `e2e-editor`, in its
 * own role "E2E visual editor", whose publish permission a test takes away and gives back. Nothing here touches
 * another page, admin or role.
 */
class EditorAccess
{
    public const PAGE_PREFIX = 'e2e-editor-';
    public const ADMIN_USERNAME = 'e2e-editor';
    public const ROLE_NAME = 'E2E visual editor';

    /** What the role may always do: open, save and restore pages in the editor. */
    private const EDIT_RESOURCES = [
        'Magento_Backend::content',
        'Magento_Backend::content_elements',
        'Magento_Cms::page',
        'Magento_Cms::save',
        'Shubo_Content::page_edit',
        'Shubo_Content::page_restore',
    ];
    private const PUBLISH_RESOURCE = 'Shubo_Content::page_publish';

    public function __construct(
        private readonly PageFactory $pageFactory,
        private readonly PageResource $pageResource,
        private readonly UserFactory $userFactory,
        private readonly UserResource $userResource,
        private readonly RoleFactory $roleFactory,
        private readonly RoleCollectionFactory $roles,
        private readonly RulesFactory $rulesFactory
    ) {
    }

    /**
     * A new, empty CMS page `e2e-editor-<name>` in all store views, active unless `$active` is false, with the
     * content heading `$heading` and the meta description `$description`; one left by an earlier run is removed first,
     * with its document and revisions.
     *
     * @return int the page's ID
     */
    public function createPage(
        string $name,
        bool $active = true,
        string $heading = '',
        string $description = ''
    ): int {
        $identifier = $this->identifier($name);
        $this->deletePage($name);
        $page = $this->pageFactory->create();
        $page->setData([
            'identifier' => $identifier,
            'title' => 'E2E editor ' . $name,
            'page_layout' => '1column',
            'content_heading' => $heading,
            'meta_description' => $description,
            'is_active' => $active ? 1 : 0,
            'content' => '',
            'stores' => [Store::DEFAULT_STORE_ID],
        ]);
        $this->pageResource->save($page);
        return (int) $page->getId();
    }

    /**
     * Deletes the page `e2e-editor-<name>`; its document and revisions go with it (Shubo_Content's observer).
     *
     * @return bool whether there was one
     */
    public function deletePage(string $name): bool
    {
        $page = $this->page($this->identifier($name));
        if ($page === null) {
            return false;
        }
        $this->pageResource->delete($page);
        return true;
    }

    /**
     * The test admin `e2e-editor` in its role, made when missing, with the page publish permission or without it.
     * The rules are saved as the role editor saves them, so Magento's ACL cache is cleaned and the next editor call
     * is checked against them.
     *
     * @return int the admin's user ID
     */
    public function setEditor(bool $publish): int
    {
        $role = $this->role() ?? $this->createRole();
        $resources = self::EDIT_RESOURCES;
        if ($publish) {
            $resources[] = self::PUBLISH_RESOURCE;
        }
        $this->rulesFactory->create()->setRoleId((int) $role->getId())->setResources($resources)->saveRel();

        $roleId = (int) $role->getId();
        $user = $this->editorUser();
        if ($user === null) {
            $user = $this->userFactory->create();
            $user->setData([
                'username' => self::ADMIN_USERNAME,
                'firstname' => 'E2E',
                'lastname' => 'Editor',
                'email' => 'e2e-editor@example.com',
                // Never used to sign in: the tests reach the editor through entry codes.
                'password' => 'E2e-' . bin2hex(random_bytes(16)) . '-1a',
                'is_active' => 1,
                'role_id' => $roleId,
            ]);
            $this->userResource->save($user);
        } elseif ((int) $user->getRole()->getId() !== $roleId || !(int) $user->getIsActive()) {
            // An admin left by an earlier run whose role was removed (or that was disabled) is put back
            // in this role, so a test never runs as an admin without one.
            $user->setRoleId($roleId)->setIsActive(1);
            $this->userResource->save($user);
        }
        return (int) $user->getId();
    }

    /**
     * Removes the test admin (its editor sessions go with it, by foreign key) and its role.
     *
     * @return bool whether either was there
     */
    public function deleteEditor(): bool
    {
        $removed = false;
        $user = $this->editorUser();
        if ($user !== null) {
            $this->userResource->delete($user);
            $removed = true;
        }
        $role = $this->role();
        if ($role !== null) {
            $role->delete();
            $removed = true;
        }
        return $removed;
    }

    /**
     * @throws NoSuchEntityException while the test admin does not exist
     */
    public function editor(): User
    {
        $user = $this->editorUser();
        if ($user === null) {
            throw new NoSuchEntityException(__('The test admin %1 does not exist.', self::ADMIN_USERNAME));
        }
        return $user;
    }

    private function editorUser(): ?User
    {
        $user = $this->userFactory->create();
        $this->userResource->load($user, self::ADMIN_USERNAME, 'username');
        return $user->getId() ? $user : null;
    }

    private function role(): ?Role
    {
        /** @var Role|null $role */
        $role = $this->roles->create()
            ->addFieldToFilter('role_name', self::ROLE_NAME)
            ->addFieldToFilter('role_type', RoleGroup::ROLE_TYPE)
            ->getFirstItem();
        return $role !== null && $role->getId() ? $role : null;
    }

    private function createRole(): Role
    {
        $role = $this->roleFactory->create();
        $role->setRoleName(self::ROLE_NAME)
            ->setRoleType(RoleGroup::ROLE_TYPE)
            ->setUserType((string) UserContextInterface::USER_TYPE_ADMIN)
            ->setParentId(0)
            ->setTreeLevel(1)
            ->save();
        return $role;
    }

    private function page(string $identifier): ?Page
    {
        $page = $this->pageFactory->create();
        $this->pageResource->load($page, $identifier, 'identifier');
        return $page->getId() ? $page : null;
    }

    /**
     * @throws InputException for a name that is not 1–40 lower-case letters, digits and hyphens
     */
    private function identifier(string $name): string
    {
        if (preg_match('/^[a-z0-9][a-z0-9-]{0,39}$/', $name) !== 1) {
            throw new InputException(__('A test page name is 1–40 lower-case letters, digits and hyphens.'));
        }
        return self::PAGE_PREFIX . $name;
    }
}
