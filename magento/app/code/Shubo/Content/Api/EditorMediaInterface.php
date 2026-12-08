<?php
declare(strict_types=1);

namespace Shubo\Content\Api;

/**
 * The editor's image upload (spec 04, sections 3.3 and 3.5), called only by the storefront: the storefront's HMAC
 * signature and an editor session, like the document routes. Needs `Magento_Cms::media_gallery`.
 *
 * Errors: 400 bad signature or timestamp, or a file that is not an accepted image (the message says why); 401
 * session expired; 403 the admin lacks the permission.
 */
interface EditorMediaInterface
{
    /**
     * Stores the image under `pub/media/wysiwyg/storefront/` and answers where. `$content` is the file, base64
     * encoded; `$fileName` only gives the stored name its readable part.
     *
     * @param string $fileName
     * @param string $content
     * @return \Shubo\Content\Api\Data\UploadedMediaInterface
     */
    public function upload(string $fileName, string $content): Data\UploadedMediaInterface;
}
