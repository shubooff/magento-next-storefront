<?php
declare(strict_types=1);

namespace Shubo\Content\Api;

/**
 * Starting and ending an editor session (spec 04, sections 3.3 and 5). Both need the storefront's signature.
 */
interface EditorSessionInterface
{
    /**
     * Turns a one-time entry code from the admin's "Edit visually" into a session. The code is used up by the first
     * call that names it, whatever that call's outcome.
     *
     * Called as `/rest/<store code>/V1/…`: the code must be for that store view. Errors: 400 bad signature or
     * timestamp; 401 unknown, used or expired code, or an admin who is inactive or locked; 403 the admin may not
     * edit that kind of entity; 404 the entity no longer exists or that store view no longer shows it; 409 the
     * code is for another store view.
     *
     * @param string $code
     * @return \Shubo\Content\Api\Data\EditorSessionStartedInterface
     */
    public function exchange(string $code): Data\EditorSessionStartedInterface;

    /**
     * Revokes the session named by the `X-Shubo-Editor-Session` header. Answers true also when it had already
     * ended.
     *
     * @return bool
     */
    public function revoke(): bool;
}
