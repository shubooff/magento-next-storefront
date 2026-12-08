<?php
declare(strict_types=1);

namespace Shubo\Content\Api\Data;

/**
 * The answer to an entry code (spec 04, section 5, step 2): the session token, what it is for, and what the admin
 * may do, for the storefront's `sf_editor` cookie.
 */
interface EditorSessionStartedInterface
{
    /**
     * The session token, sent back as `X-Shubo-Editor-Session`. Magento keeps only its hash.
     *
     * @return string
     */
    public function getToken(): string;

    /**
     * When the session ends, in unix seconds.
     *
     * @return int
     */
    public function getExpiresAt(): int;

    /**
     * The store view's code.
     *
     * @return string
     */
    public function getStoreCode(): string;

    /**
     * `cms-page` or `cms-block`: the entity the editor opens first.
     *
     * @return string
     */
    public function getEntityType(): string;

    /**
     * @return int
     */
    public function getEntityId(): int;

    /**
     * What the admin may do now, as `<type>:<action>` (`cms-page:publish`); Magento checks again on every call.
     *
     * @return string[]
     */
    public function getPermissions(): array;
}
