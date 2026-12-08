<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Rest;

use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\Webapi\Exception as WebapiException;
use Magento\Framework\Webapi\Rest\Request;
use Magento\Store\Model\StoreManagerInterface;
use Shubo\Content\Api\Data\EditorSessionStartedInterface;
use Shubo\Content\Api\EditorSessionInterface;
use Shubo\Content\Model\Action;
use Shubo\Content\Model\Admin\EntryLink;
use Shubo\Content\Model\Auth\Authenticator;
use Shubo\Content\Model\Auth\EditorSessions;
use Shubo\Content\Model\Auth\SignedRequest;
use Shubo\Content\Model\CmsEntities;
use Shubo\Content\Model\Data\EditorSessionStarted;
use Shubo\Content\Model\EntityType;
use Shubo\Content\Model\Permissions;

class EditorSession implements EditorSessionInterface
{
    public function __construct(
        private readonly Request $request,
        private readonly Authenticator $authenticator,
        private readonly EditorSessions $sessions,
        private readonly Permissions $permissions,
        private readonly CmsEntities $entities,
        private readonly StoreManagerInterface $storeManager,
        private readonly EntryLink $entryLink
    ) {
    }

    public function exchange(string $code): EditorSessionStartedInterface
    {
        $now = time();
        $this->authenticator->verifySignature(SignedRequest::fromRequest($this->request), $now);
        $entry = preg_match('/^[0-9a-f]{64}$/', $code) === 1 ? $this->sessions->takeCode($code, $now) : null;
        if ($entry === null) {
            throw new WebapiException(
                __('This entry link has expired or was already used. Open the editor again from Magento admin.'),
                0,
                WebapiException::HTTP_UNAUTHORIZED
            );
        }
        $admin = $this->authenticator->activeAdmin($entry['admin_user_id'], $now);
        $type = $entry['entity_type'];
        if (!$this->permissions->isAllowed($admin, $type, Action::Edit)) {
            throw new WebapiException(
                __('You are not allowed to edit this content.'),
                0,
                WebapiException::HTTP_FORBIDDEN
            );
        }
        $this->entities->load($type, $entry['entity_id']);
        $current = $this->storeManager->getStore();
        if ((int) $current->getId() !== $entry['store_id']) {
            throw new WebapiException(
                __('This entry link is for another store view. Open the editor again from Magento admin.'),
                0,
                409
            );
        }
        if (!isset($this->entryLink->storeViews($type, $entry['entity_id'])[$entry['store_id']])) {
            throw new NoSuchEntityException(
                __('This content is no longer shown in the store view of this entry link.')
            );
        }
        $storeCode = (string) $current->getCode();

        $granted = [];
        foreach (EntityType::cases() as $kind) {
            foreach ($this->permissions->summary($admin, $kind) as $action => $allowed) {
                if ($allowed) {
                    $granted[] = $kind->urlName() . ':' . $action;
                }
            }
        }
        return new EditorSessionStarted(
            $this->sessions->create((int) $admin->getId(), $entry['store_id'], $now),
            $now + EditorSessions::SESSION_LIFETIME,
            $storeCode,
            $type->urlName(),
            $entry['entity_id'],
            $granted
        );
    }

    public function revoke(): bool
    {
        $request = SignedRequest::fromRequest($this->request);
        $this->authenticator->verifySignature($request);
        $this->sessions->revoke($request->sessionToken);
        return true;
    }
}
