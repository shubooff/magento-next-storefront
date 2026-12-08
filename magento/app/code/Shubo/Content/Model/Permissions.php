<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Framework\Acl\Builder as AclBuilder;
use Magento\Framework\Authorization\Policy\Acl as AclPolicy;
use Magento\User\Model\User;
use Shubo\Content\Exception\NotAllowedException;

/**
 * The acting admin's permissions, asked of Magento's ACL on every call (spec 04, section 3.4). An inactive or
 * unsaved user is allowed nothing.
 *
 * Magento 2.4.9 builds the in-memory ACL with the rules of the first role it is asked about only
 * (`CurrentRoleContext`), so a later question about another role in the same process would be answered from the
 * wrong rules. Each check therefore starts from a fresh in-memory ACL; the rule data itself stays in Magento's
 * ACL cache. The concrete ACL policy is used, not the interface, whose base preference in app/etc/di.xml allows
 * everything.
 */
class Permissions
{
    public function __construct(private readonly AclPolicy $policy, private readonly AclBuilder $builder)
    {
    }

    public function isAllowed(User $user, EntityType $type, Action $action): bool
    {
        return $this->isAllowedResource($user, $type->resource($action));
    }

    /**
     * A resource that is not one of the module's own, such as `Magento_Cms::media_gallery` for uploads.
     */
    public function isAllowedResource(User $user, string $resource): bool
    {
        if (!$user->getId() || !(int) $user->getIsActive()) {
            return false;
        }
        $role = $user->getAclRole();
        if ($role === null || $role === '') {
            return false;
        }
        $this->builder->resetRuntimeAcl();
        return $this->policy->isAllowed((string) $role, $resource);
    }

    /**
     * @throws NotAllowedException
     */
    public function assertAllowed(User $user, EntityType $type, Action $action): void
    {
        if (!$this->isAllowed($user, $type, $action)) {
            throw new NotAllowedException(__('You are not allowed to %1 this content.', $action->value));
        }
    }

    /**
     * What the admin may do with this kind of entity, for the editor's interface.
     *
     * @return array<string, bool> keyed by `Action` value
     */
    public function summary(User $user, EntityType $type): array
    {
        $summary = [];
        foreach (Action::cases() as $action) {
            $summary[$action->value] = $this->isAllowed($user, $type, $action);
        }
        return $summary;
    }
}
