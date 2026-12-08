<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Plugin;

use Magento\Customer\Model\AccountConfirmation;
use Shubo\E2eFixtures\Model\ConfirmationSwitch;

/**
 * While a test has the confirmation switch on (#360, ConfirmationSwitch), Magento asks every new customer to confirm
 * the address, as with `customer/create_account/confirm` set. Every place Magento decides this (registration, the
 * confirmation e-mail, sign-in) asks `AccountConfirmation::isConfirmationRequired()`.
 */
class ForcedAccountConfirmation
{
    public function __construct(private readonly ConfirmationSwitch $switch)
    {
    }

    /**
     * @SuppressWarnings(PHPMD.UnusedFormalParameter)
     */
    public function afterIsConfirmationRequired(AccountConfirmation $subject, bool $result): bool
    {
        return $result || $this->switch->isOn();
    }
}
