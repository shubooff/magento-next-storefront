<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Model\Resolver;

use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Query\ResolverInterface;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
use Shubo\HeadlessGraphQl\Model\NewsletterLink;

/**
 * What `confirmNewsletterSubscription(input)` and `unsubscribeNewsletterByCode(input)` share (spec 08 section 5,
 * D-136): the newsletter e-mails' links, with the subscriber ID and code they carry, in the request's website. No
 * sign-in and no bot check: the code, 32 random characters Magento keeps for the subscriber, is the proof.
 */
abstract class NewsletterByCode implements ResolverInterface
{
    public function __construct(protected readonly NewsletterLink $links)
    {
    }

    /** Acts on the link; answers the subscriber's `SubscriptionStatusesEnum` name. */
    abstract protected function act(int $id, string $code, int $websiteId): string;

    /**
     * @param array<string, mixed>|null $value
     * @param array<string, mixed>|null $args
     * @return array{status: string}
     */
    public function resolve(Field $field, $context, ResolveInfo $info, ?array $value = null, ?array $args = null): array
    {
        $input = is_array($args['input'] ?? null) ? $args['input'] : [];
        $websiteId = (int) $context->getExtensionAttributes()->getStore()->getWebsiteId();
        return ['status' => $this->act((int) ($input['id'] ?? 0), (string) ($input['code'] ?? ''), $websiteId)];
    }
}
