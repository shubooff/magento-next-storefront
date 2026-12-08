<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Rest;

use Magento\Framework\Phrase;
use Magento\Framework\Webapi\Exception as WebapiException;
use Magento\Framework\Webapi\Rest\Request;
use Magento\User\Model\User;
use Shubo\Content\Api\Data;
use Shubo\Content\Api\EditorDocumentInterface;
use Shubo\Content\Exception\NotAllowedException;
use Shubo\Content\Exception\StaleLockException;
use Shubo\Content\Model\Auth\Authenticator;
use Shubo\Content\Model\Auth\SignedRequest;
use Shubo\Content\Model\DocumentService;
use Shubo\Content\Model\EntityType;

/**
 * Authenticates the call, then hands it to the document service and turns its refusals into the HTTP codes the
 * storefront acts on (spec 04, section 5, step 5).
 */
class EditorDocument implements EditorDocumentInterface
{
    public function __construct(
        private readonly Request $request,
        private readonly Authenticator $authenticator,
        private readonly DocumentService $documents
    ) {
    }

    public function get(string $type, int $id): Data\DocumentInterface
    {
        return $this->call($type, fn (EntityType $t, User $u) => $this->documents->get($t, $id, $u));
    }

    public function saveDraft(
        string $type,
        int $id,
        string $json,
        int $lockVersion,
        int $schemaVersion = 1
    ): Data\DraftSavedInterface {
        return $this->call(
            $type,
            fn (EntityType $t, User $u)
                => $this->documents->saveDraft($t, $id, $json, $schemaVersion, $lockVersion, $u)
        );
    }

    public function publish(string $type, int $id, int $lockVersion, ?string $note = null): Data\PublishedInterface
    {
        return $this->call(
            $type,
            fn (EntityType $t, User $u) => $this->documents->publish($t, $id, $lockVersion, $u, $note)
        );
    }

    public function discardDraft(string $type, int $id, int $lockVersion): Data\DocumentInterface
    {
        return $this->call(
            $type,
            fn (EntityType $t, User $u) => $this->documents->discardDraft($t, $id, $lockVersion, $u)
        );
    }

    public function listRevisions(string $type, int $id, int $page = 1): Data\RevisionListInterface
    {
        return $this->call($type, fn (EntityType $t, User $u) => $this->documents->listRevisions($t, $id, $page, $u));
    }

    public function getRevision(string $type, int $id, int $revision): Data\RevisionInterface
    {
        return $this->call($type, fn (EntityType $t, User $u) => $this->documents->getRevision($t, $id, $revision, $u));
    }

    public function restore(string $type, int $id, int $revision, int $lockVersion): Data\DocumentInterface
    {
        return $this->call(
            $type,
            fn (EntityType $t, User $u) => $this->documents->restore($t, $id, $revision, $lockVersion, $u)
        );
    }

    /**
     * @template T
     * @param callable(EntityType, User): T $operation
     * @return T
     */
    private function call(string $type, callable $operation): mixed
    {
        $user = $this->authenticator->authenticate(SignedRequest::fromRequest($this->request));
        try {
            return $operation(EntityType::fromUrl($type), $user);
        } catch (StaleLockException $e) {
            throw new WebapiException(
                __('The document was changed by another save. Load it again or overwrite it.'),
                0,
                409,
                ['lock_version' => $e->currentLockVersion]
            );
        } catch (NotAllowedException $e) {
            throw new WebapiException(new Phrase($e->getMessage()), 0, WebapiException::HTTP_FORBIDDEN);
        }
    }
}
