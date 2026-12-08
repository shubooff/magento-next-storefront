<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Model\Resolver;

/**
 * `unsubscribeNewsletterByCode(input: { id, code })`: the unsubscribe link of Magento's newsletters (D-136).
 */
class UnsubscribeNewsletterByCode extends NewsletterByCode
{
    protected function act(int $id, string $code, int $websiteId): string
    {
        return $this->links->unsubscribe($id, $code, $websiteId);
    }
}
