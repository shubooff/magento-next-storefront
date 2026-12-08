<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Test\Unit\Model;

use Magento\Framework\Exception\AuthorizationException;
use Magento\Framework\Exception\NoSuchEntityException;
use PHPUnit\Framework\TestCase;
use Shubo\E2eFixtures\Model\Guard;

class GuardTest extends TestCase
{
    private const TOKEN = '0123456789abcdef0123456789abcdef';

    public function testUnsetTokenAnswersNotFound(): void
    {
        $this->expectException(NoSuchEntityException::class);
        Guard::verify('', self::TOKEN);
    }

    public function testShortTokenCountsAsUnset(): void
    {
        $this->expectException(NoSuchEntityException::class);
        Guard::verify('short', 'short');
    }

    public function testMissingHeaderIsRefused(): void
    {
        $this->expectException(AuthorizationException::class);
        Guard::verify(self::TOKEN, '');
    }

    public function testWrongTokenIsRefused(): void
    {
        $this->expectException(AuthorizationException::class);
        Guard::verify(self::TOKEN, strrev(self::TOKEN));
    }

    public function testRightTokenPasses(): void
    {
        Guard::verify(self::TOKEN, self::TOKEN);
        $this->addToAssertionCount(1);
    }
}
