<?php
declare(strict_types=1);

namespace Shubo\NextCache\Cron;

use Shubo\NextCache\Model\Worker;

/**
 * Started every minute in its own cron group; loops for at most 50 seconds.
 */
class Drain
{
    public function __construct(private readonly Worker $worker)
    {
    }

    public function execute(): void
    {
        $this->worker->run(50);
    }
}
