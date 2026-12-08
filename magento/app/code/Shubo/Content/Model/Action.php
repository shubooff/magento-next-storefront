<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

/**
 * What an admin may do to a document. Loading, saving and discarding a draft and reading revisions are `Edit`
 * (spec 04, section 3.4).
 */
enum Action: string
{
    case Edit = 'edit';
    case Publish = 'publish';
    case Restore = 'restore';
}
