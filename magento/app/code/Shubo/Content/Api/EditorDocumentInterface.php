<?php
declare(strict_types=1);

namespace Shubo\Content\Api;

/**
 * The editor's document routes (spec 04, section 3.3), called only by the storefront: every call carries the
 * storefront's HMAC signature and an editor session token. `$type` is `cms-page` or `cms-block`.
 *
 * Errors: 400 bad signature, timestamp or tree; 401 session expired; 403 the admin lacks the permission; 404 no
 * such page, block or revision; 409 stale `lock_version` (the current one is in the error's `parameters`).
 */
interface EditorDocumentInterface
{
    /**
     * The draft, else the published tree, else an empty tree. Needs `…_edit`.
     *
     * @param string $type
     * @param int $id
     * @return \Shubo\Content\Api\Data\DocumentInterface
     */
    public function get(string $type, int $id): Data\DocumentInterface;

    /**
     * Needs `…_edit`. `$json` is the tree serialised as a string; `$lockVersion` is 0 for a page's first draft.
     *
     * @param string $type
     * @param int $id
     * @param string $json
     * @param int $lockVersion
     * @param int $schemaVersion
     * @return \Shubo\Content\Api\Data\DraftSavedInterface
     */
    public function saveDraft(
        string $type,
        int $id,
        string $json,
        int $lockVersion,
        int $schemaVersion = 1
    ): Data\DraftSavedInterface;

    /**
     * Needs `…_publish`.
     *
     * @param string $type
     * @param int $id
     * @param int $lockVersion
     * @param string|null $note
     * @return \Shubo\Content\Api\Data\PublishedInterface
     */
    public function publish(string $type, int $id, int $lockVersion, ?string $note = null): Data\PublishedInterface;

    /**
     * Needs `…_edit`.
     *
     * @param string $type
     * @param int $id
     * @param int $lockVersion
     * @return \Shubo\Content\Api\Data\DocumentInterface
     */
    public function discardDraft(string $type, int $id, int $lockVersion): Data\DocumentInterface;

    /**
     * Newest first, 20 a page. Needs `…_edit`.
     *
     * @param string $type
     * @param int $id
     * @param int $page
     * @return \Shubo\Content\Api\Data\RevisionListInterface
     */
    public function listRevisions(string $type, int $id, int $page = 1): Data\RevisionListInterface;

    /**
     * Needs `…_edit`.
     *
     * @param string $type
     * @param int $id
     * @param int $revision
     * @return \Shubo\Content\Api\Data\RevisionInterface
     */
    public function getRevision(string $type, int $id, int $revision): Data\RevisionInterface;

    /**
     * Copies the revision into the draft. Needs `…_restore`.
     *
     * @param string $type
     * @param int $id
     * @param int $revision
     * @param int $lockVersion
     * @return \Shubo\Content\Api\Data\DocumentInterface
     */
    public function restore(string $type, int $id, int $revision, int $lockVersion): Data\DocumentInterface;
}
