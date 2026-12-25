<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Test\Unit\Model;

use Magento\Framework\Notification\NotifierInterface;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use Shubo\StripeCompanion\Model\CartWithoutOrder;
use Shubo\StripeCompanion\Model\ShopNotice;

/**
 * What the shop has to look at at Stripe (D-237): one log line and one message in the admin's inbox, each without the payment's ID.
 */
class ShopNoticeTest extends TestCase
{
    public function testAGonePaymentIsOneWarningAndOneMessage(): void
    {
        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects($this->once())->method('warning')
            ->with($this->stringContains('no longer exists'), ['cart' => 12, 'order_number' => '000000042']);
        $inbox = $this->createMock(NotifierInterface::class);
        $inbox->expects($this->once())->method('addMajor')->with($this->anything(), $this->logicalAnd(
            $this->stringContains('000000042'),
            $this->logicalNot($this->stringContains('pi_'))
        ));
        (new ShopNotice($inbox, $logger))->paymentGone(new CartWithoutOrder(12, '000000042', 1, 0, 'pi_secretive'));
    }

    public function testAnInboxThatCannotBeWrittenStopsNothing(): void
    {
        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects($this->exactly(2))->method('error');
        $inbox = $this->createStub(NotifierInterface::class);
        $inbox->method('addMajor')->willThrowException(new \RuntimeException('no table'));
        (new ShopNotice($inbox, $logger))->searchKeepsFailing(new CartWithoutOrder(12, '000000042', 1));
    }
}
