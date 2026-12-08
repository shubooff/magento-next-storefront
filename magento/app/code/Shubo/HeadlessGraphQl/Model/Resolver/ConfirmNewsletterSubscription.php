<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Model\Resolver;

/**
 * `confirmNewsletterSubscription(input: { id, code })`: the newsletter confirmation e-mail's link (D-136).
 */
class ConfirmNewsletterSubscription extends NewsletterByCode
{
    protected function act(int $id, string $code, int $websiteId): string
    {
        return $this->links->confirm($id, $code, $websiteId);
    }
}
