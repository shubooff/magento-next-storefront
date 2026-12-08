<?php
declare(strict_types=1);

namespace Shubo\Content\Cron;

use Shubo\Content\Model\Auth\EditorSessions;

/** Daily: removes expired entry codes and editor sessions, which no check accepts anyway. */
class PurgeEditorSessions
{
    public function __construct(private readonly EditorSessions $sessions)
    {
    }

    public function execute(): void
    {
        $this->sessions->purgeExpired();
    }
}
