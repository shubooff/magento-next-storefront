<?php
declare(strict_types=1);

namespace Shubo\Content\Test\Integration\Support;

use Magento\Framework\Event\ManagerInterface;

/** Records events instead of dispatching them. */
final class RecordingEventManager implements ManagerInterface
{
    /** @var array<int, array{0: string, 1: array<string, mixed>}> */
    public array $dispatched = [];

    public function dispatch($eventName, array $data = [])
    {
        $this->dispatched[] = [$eventName, $data];
    }

    /**
     * The identities of the objects passed to `clean_cache_by_tags`.
     *
     * @return string[][]
     */
    public function cleanedTags(): array
    {
        $tags = [];
        foreach ($this->dispatched as [$name, $data]) {
            if ($name === 'clean_cache_by_tags') {
                $tags[] = $data['object']->getIdentities();
            }
        }
        return $tags;
    }
}
