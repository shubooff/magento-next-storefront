<?php
declare(strict_types=1);

namespace Shubo\Content\Plugin\Adminhtml;

use Magento\Cms\Model\Block\DataProvider as BlockDataProvider;
use Magento\Cms\Model\Page\DataProvider as PageDataProvider;
use Magento\Framework\App\RequestInterface;
use Shubo\Content\Model\ContentStatus;
use Shubo\Content\Model\DocumentPresence;
use Shubo\Content\Model\EntityType;

/**
 * The settings form of a page or block keeps only what the storefront reads (spec 04, sections 3.5 and 3.6; D-085,
 * D-114). Hidden, so no stored value changes (a hidden field is still submitted): a page's layout, its Design and
 * Custom Design Update sections and meta keywords; and the WYSIWYG content field of every entity, replaced by a note:
 * edited visually (a document), no content yet (none), or, for HTML, that it is not on the shop until converted,
 * with a Convert to visual button.
 */
class VisualContentField
{
    public const NOTE = 'shubo_visual_content_note';

    public function __construct(
        private readonly RequestInterface $request,
        private readonly DocumentPresence $documents,
        private readonly ContentStatus $status
    ) {
    }

    public function afterGetMeta(PageDataProvider|BlockDataProvider $subject, array $meta): array
    {
        $isPage = $subject instanceof PageDataProvider;
        [$type, $param, $fieldset] = $isPage
            ? [EntityType::Page, 'page_id', 'content']
            : [EntityType::Block, 'block_id', 'general'];
        if ($isPage) {
            foreach (['design', 'custom_design_update'] as $section) {
                $meta[$section]['arguments']['data']['config']['visible'] = false;
            }
            $meta['search_engine_optimisation']['children']['meta_keywords']['arguments']['data']['config']['visible'] = false;
        }
        $id = (int) $this->request->getParam($param);
        $visual = $id > 0 && $this->documents->exists($type, $id);
        $html = !$visual && $id > 0 && ContentStatus::hasHtml($this->status->content($type, $id));
        $meta[$fieldset]['children']['content']['arguments']['data']['config']['visible'] = false;
        $what = $type === EntityType::Page ? __('page') : __('block');
        $note = match (true) {
            $visual => __('This %1 is edited visually. Use "Edit visually" to change its content.', $what),
            $html => __(
                'This %1 holds HTML, which the shop does not show. Convert it to visual to make an unpublished draft of blocks from it, check it in the visual editor and publish it.',
                $what
            ),
            $id > 0 => __('This %1 has no content yet. Use "Edit visually" to make it with blocks.', $what),
            default => __('Content is made with blocks in the visual editor. Use "Save and edit visually" to start.'),
        };
        $meta[$fieldset]['children'][self::NOTE]['arguments']['data']['config'] = [
            'componentType' => 'container',
            'component' => 'Magento_Ui/js/form/components/html',
            'additionalClasses' => 'admin__fieldset-note',
            'content' => (string) $note,
            'sortOrder' => 1000,
        ];
        return $meta;
    }
}
