<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Auth;

use Magento\Framework\App\ResourceConnection;
use Shubo\Content\Model\EntityType;

/**
 * One-time entry codes and editor sessions in `shubo_content_editor_session` (spec 04, section 5). Only hashes
 * are stored. A code names the admin, the entity and the store view it was made for; a session names the admin
 * and the store view only.
 */
class EditorSessions
{
    public const TABLE = 'shubo_content_editor_session';
    public const KIND_CODE = 'code';
    public const KIND_SESSION = 'session';
    public const SESSION_LIFETIME = 8 * 3600;
    public const CODE_LIFETIME = 60;

    public function __construct(private readonly ResourceConnection $resource)
    {
    }

    /**
     * Starts a session for the admin and store view and returns its token, which is never stored.
     */
    public function create(int $adminUserId, int $storeId, ?int $now = null): string
    {
        $token = bin2hex(random_bytes(32));
        $this->resource->getConnection()->insert($this->table(), [
            'kind' => self::KIND_SESSION,
            'token_hash' => self::hash($token),
            'admin_user_id' => $adminUserId,
            'store_id' => $storeId,
            'expires_at' => ($now ?? time()) + self::SESSION_LIFETIME,
            'created_at' => gmdate('Y-m-d H:i:s', $now ?? time()),
        ]);
        return $token;
    }

    /**
     * Makes a one-time entry code for the admin, entity and store view and returns it; it is never stored.
     */
    public function createCode(
        int $adminUserId,
        EntityType $type,
        int $entityId,
        int $storeId,
        ?int $now = null
    ): string {
        $code = bin2hex(random_bytes(32));
        $this->resource->getConnection()->insert($this->table(), [
            'kind' => self::KIND_CODE,
            'token_hash' => self::hash($code),
            'admin_user_id' => $adminUserId,
            'entity_type' => $type->value,
            'entity_id' => $entityId,
            'store_id' => $storeId,
            'expires_at' => ($now ?? time()) + self::CODE_LIFETIME,
            'created_at' => gmdate('Y-m-d H:i:s', $now ?? time()),
        ]);
        return $code;
    }

    /**
     * Uses up the code: whatever the outcome, it never works again. Of two requests with the same code, only the
     * one whose delete removed the row gets an answer.
     *
     * @return array{admin_user_id: int, entity_type: EntityType, entity_id: int, store_id: int}|null what the code
     *     was made for, or null for an unknown, used or expired code
     */
    public function takeCode(string $code, ?int $now = null): ?array
    {
        if ($code === '') {
            return null;
        }
        $db = $this->resource->getConnection();
        $row = $db->fetchRow(
            $db->select()
                ->from($this->table(), ['session_id', 'admin_user_id', 'entity_type', 'entity_id', 'store_id', 'expires_at'])
                ->where('kind = ?', self::KIND_CODE)
                ->where('token_hash = ?', self::hash($code))
        );
        if ($row === false || $db->delete($this->table(), ['session_id = ?' => (int) $row['session_id']]) !== 1) {
            return null;
        }
        $type = EntityType::tryFrom((string) $row['entity_type']);
        if ($type === null || (int) $row['expires_at'] <= ($now ?? time())) {
            return null;
        }
        return [
            'admin_user_id' => (int) $row['admin_user_id'],
            'entity_type' => $type,
            'entity_id' => (int) $row['entity_id'],
            'store_id' => (int) $row['store_id'],
        ];
    }

    /**
     * @return array{admin_user_id: int, store_id: int, expires_at: int}|null the live session with this token
     */
    public function find(string $token, ?int $now = null): ?array
    {
        if ($token === '') {
            return null;
        }
        $db = $this->resource->getConnection();
        $row = $db->fetchRow(
            $db->select()->from($this->table(), ['admin_user_id', 'store_id', 'expires_at'])
                ->where('kind = ?', self::KIND_SESSION)
                ->where('token_hash = ?', self::hash($token))
                ->where('expires_at > ?', $now ?? time())
        );
        return $row === false ? null : [
            'admin_user_id' => (int) $row['admin_user_id'],
            'store_id' => (int) $row['store_id'],
            'expires_at' => (int) $row['expires_at'],
        ];
    }

    /** Ends the session with this token, if there is one. */
    public function revoke(string $token): void
    {
        if ($token === '') {
            return;
        }
        $this->resource->getConnection()->delete($this->table(), [
            'kind = ?' => self::KIND_SESSION,
            'token_hash = ?' => self::hash($token),
        ]);
    }

    /**
     * Removes expired codes and sessions.
     *
     * @return int the number of rows removed
     */
    public function purgeExpired(?int $now = null): int
    {
        return $this->resource->getConnection()->delete($this->table(), ['expires_at <= ?' => $now ?? time()]);
    }

    public static function hash(string $token): string
    {
        return hash('sha256', $token);
    }

    private function table(): string
    {
        return $this->resource->getTableName(self::TABLE);
    }
}
