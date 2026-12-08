<?php
declare(strict_types=1);

namespace Shubo\NextCache\Block\Adminhtml;

use Magento\Backend\Block\Template\Context;
use Magento\Config\Block\System\Config\Form\Field;
use Magento\Framework\Data\Form\Element\AbstractElement;
use Shubo\NextCache\Model\Status;

/**
 * The delivery status on the configuration page, the same as shubo:nextcache:status.
 */
class StatusField extends Field
{
    public function __construct(
        Context $context,
        private readonly Status $status,
        array $data = []
    ) {
        parent::__construct($context, $data);
    }

    protected function _getElementHtml(AbstractElement $element): string
    {
        try {
            $status = $this->status->read();
        } catch (\Throwable $e) {
            return $this->escapeHtml(__('Status unavailable: %1', $e->getMessage()));
        }
        $html = '<p>' . $this->escapeHtml(__('%1 tag(s) pending fan-out.', $status['pending'])) . '</p>';
        if ($status['targets'] === []) {
            return $html . '<p>' . $this->escapeHtml(__('No target configured.')) . '</p>';
        }
        $html .= '<table class="data-grid"><thead><tr>';
        foreach (['Target', 'URL', 'State', 'Queued', 'Failures', 'Next attempt', 'Last success', 'Last error'] as $label) {
            $html .= '<th class="data-grid-th">' . $this->escapeHtml(__($label)) . '</th>';
        }
        $html .= '</tr></thead><tbody>';
        foreach ($status['targets'] as $row) {
            $html .= '<tr>';
            foreach ($row as $value) {
                $html .= '<td>' . $this->escapeHtml($value) . '</td>';
            }
            $html .= '</tr>';
        }
        return $html . '</tbody></table>';
    }
}
