<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

use Magento\Framework\App\ResourceConnection;
use Magento\Framework\DB\Select;

/**
 * A page's or block's content status (spec 04, section 3.6; D-114). The document decides; `content` counts only
 * where there is no document:
 *
 * - *Published*: a published tree and no draft.
 * - *Unpublished changes*: a published tree and a draft.
 * - *Never published*: a document never published (a converted entity until its first publish included), or no
 *   document and an empty `content` (a new page).
 * - *HTML – not shown*: no document and a non-empty `content` (one with a character other than white space); the
 *   shop shows it nowhere until it is converted and published (D-114).
 *
 * The lists read it in the same query as their page of rows (`joinTo`); one entity's is `forEntity`.
 */
class ContentStatus
{
    public const PUBLISHED = 'published';
    public const UNPUBLISHED_CHANGES = 'unpublished_changes';
    public const NEVER_PUBLISHED = 'never_published';
    public const HTML = 'html';

    /**
     * A character other than ASCII white space (space, tab, line feed, vertical tab, form feed, return), the same in
     * PHP and in MariaDB's REGEXP, where `[:space:]` would also take Unicode spaces such as the no-break space.
     */
    private const HAS_HTML = '/[^ \t\n\v\f\r]/';

    /** The aliases `joinTo` adds to a select, each also mapped for filters and sorting. */
    public const COLUMNS = ['content_status', 'last_published_at', 'last_published_by', 'last_edited_at', 'last_edited_by'];

    public function __construct(private readonly ResourceConnection $resource)
    {
    }

    /** @return array<string, string> status => label, in the order the filter lists them */
    public static function labels(): array
    {
        return [
            self::PUBLISHED => (string) __('Published'),
            self::UNPUBLISHED_CHANGES => (string) __('Unpublished changes'),
            self::NEVER_PUBLISHED => (string) __('Never published'),
            // The shop shows content only from its published tree (D-114).
            self::HTML => (string) __('HTML – not shown'),
        ];
    }

    public static function hasHtml(?string $content): bool
    {
        return $content !== null && preg_match(self::HAS_HTML, $content) === 1;
    }

    /** One entity's status, from its document row (or none) and its `content`. */
    public static function of(?array $document, ?string $content): string
    {
        if ($document === null) {
            return self::hasHtml($content) ? self::HTML : self::NEVER_PUBLISHED;
        }
        if ($document['published_json'] === null) {
            return self::NEVER_PUBLISHED;
        }
        return $document['draft_json'] === null ? self::PUBLISHED : self::UNPUBLISHED_CHANGES;
    }

    /** A page's or block's stored `content`, or null when there is no such entity. */
    public function content(EntityType $type, int $id): ?string
    {
        [$table, $column] = $type === EntityType::Page ? ['cms_page', 'page_id'] : ['cms_block', 'block_id'];
        $db = $this->resource->getConnection();
        $content = $db->fetchOne(
            $db->select()->from($this->resource->getTableName($table), ['content'])->where("$column = ?", $id)
        );
        return $content === false ? null : $content;
    }

    public function forEntity(EntityType $type, int $id, ?string $content): string
    {
        $db = $this->resource->getConnection();
        $row = $db->fetchRow(
            $db->select()
                ->from($this->resource->getTableName(DocumentService::DOCUMENTS), ['published_json', 'draft_json'])
                ->where('entity_type = ?', $type->value)
                ->where('entity_id = ?', $id)
        );
        return self::of($row ?: null, $content);
    }

    /**
     * Left-joins the document, its published revision and the draft's admin to a select over `main_table` (a CMS
     * page or block collection) and adds the columns of `COLUMNS`.
     *
     * @return array<string, \Zend_Db_Expr> alias => expression, for a collection's filter map
     */
    public function joinTo(Select $select, EntityType $type, string $idColumn): array
    {
        $documents = $this->resource->getTableName(DocumentService::DOCUMENTS);
        $revisions = $this->resource->getTableName(DocumentService::REVISIONS);
        $admins = $this->resource->getTableName('admin_user');
        $db = $this->resource->getConnection();
        $select
            ->joinLeft(
                ['shubo_doc' => $documents],
                sprintf('shubo_doc.entity_id = main_table.%s AND %s', $idColumn, $db->quoteInto('shubo_doc.entity_type = ?', $type->value)),
                []
            )
            ->joinLeft(['shubo_rev' => $revisions], 'shubo_rev.revision_id = shubo_doc.published_revision_id', [])
            ->joinLeft(
                ['shubo_editor' => $admins],
                'shubo_editor.user_id = shubo_doc.draft_updated_by AND shubo_doc.draft_json IS NOT NULL',
                []
            );
        $expressions = self::expressions($db);
        $select->columns($expressions);
        return $expressions;
    }

    /** @return array<string, \Zend_Db_Expr> */
    private static function expressions(\Magento\Framework\DB\Adapter\AdapterInterface $db): array
    {
        // The same characters as `hasHtml` (`HAS_HTML`): the backslash escapes reach the regular expression.
        $hasHtml = "COALESCE(main_table.content, '') REGEXP " . $db->quote('[^ \\t\\n\\v\\f\\r]');
        return [
            'content_status' => new \Zend_Db_Expr(sprintf(
                "CASE WHEN shubo_doc.document_id IS NULL THEN (CASE WHEN %s THEN %s ELSE %s END)"
                . " WHEN shubo_doc.published_json IS NULL THEN %s"
                . " WHEN shubo_doc.draft_json IS NULL THEN %s ELSE %s END",
                $hasHtml,
                $db->quote(self::HTML),
                $db->quote(self::NEVER_PUBLISHED),
                $db->quote(self::NEVER_PUBLISHED),
                $db->quote(self::PUBLISHED),
                $db->quote(self::UNPUBLISHED_CHANGES)
            )),
            'last_published_at' => new \Zend_Db_Expr('shubo_doc.published_at'),
            // The revision's snapshot of its author's name, so it survives a deleted admin (D-114).
            'last_published_by' => new \Zend_Db_Expr('shubo_rev.author_name'),
            'last_edited_at' => new \Zend_Db_Expr('IF(shubo_doc.draft_json IS NULL, NULL, shubo_doc.draft_updated_at)'),
            // The user name, as the revision's snapshot holds the publisher's.
            'last_edited_by' => new \Zend_Db_Expr('shubo_editor.username'),
        ];
    }
}
