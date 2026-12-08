<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Rest;

use Magento\Framework\Phrase;
use Magento\Framework\Webapi\Exception as WebapiException;
use Magento\Framework\Webapi\Rest\Request;
use Shubo\Content\Api\Data\UploadedMediaInterface;
use Shubo\Content\Api\EditorMediaInterface;
use Shubo\Content\Exception\InvalidMediaException;
use Shubo\Content\Exception\NotAllowedException;
use Shubo\Content\Model\Auth\Authenticator;
use Shubo\Content\Model\Auth\SignedRequest;
use Shubo\Content\Model\MediaUpload;

/**
 * Authenticates the call, then hands the decoded file to the upload service: 400 with the reason, and
 * `parameters.reason` "image", for a file that is not an accepted image; 403 without `Magento_Cms::media_gallery`
 * (spec 04, sections 3.4 and 3.5).
 */
class EditorMedia implements EditorMediaInterface
{
    public function __construct(
        private readonly Request $request,
        private readonly Authenticator $authenticator,
        private readonly MediaUpload $media
    ) {
    }

    public function upload(string $fileName, string $content): UploadedMediaInterface
    {
        $user = $this->authenticator->authenticate(SignedRequest::fromRequest($this->request));
        $binary = base64_decode($content, true);
        try {
            if ($binary === false) {
                throw new InvalidMediaException(__('The file is not valid base64.'));
            }
            return $this->media->upload($user, $fileName, $binary);
        } catch (InvalidMediaException $e) {
            // The marker tells the storefront this 400 is the file's fault, with a message for the editor, not a
            // rejected signature.
            throw new WebapiException(
                new Phrase($e->getMessage()),
                0,
                WebapiException::HTTP_BAD_REQUEST,
                ['reason' => 'image']
            );
        } catch (NotAllowedException $e) {
            throw new WebapiException(new Phrase($e->getMessage()), 0, WebapiException::HTTP_FORBIDDEN);
        }
    }
}
