<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Console\Command;

use Magento\Framework\App\Area;
use Magento\Framework\App\State;
use Magento\Framework\Exception\LocalizedException;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;
use Shubo\E2eFixtures\Model\Installer;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Helper\Table;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * `bin/magento shubo:e2e-fixtures:install` (spec 10, section 2).
 */
class InstallCommand extends Command
{
    public function __construct(
        private readonly Installer $installer,
        private readonly State $state,
        private readonly StoreManagerInterface $storeManager
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->setName('shubo:e2e-fixtures:install')
            ->setDescription('Installs the browser-test fixtures (Shubo_E2eFixtures), then puts every fixture product\'s price and stock back and enables it again. Safe to run again.')
            ->addOption('reset', null, InputOption::VALUE_NONE, 'Only put the fixture products\' price and stock back and enable them again')
            ->addOption('remove', null, InputOption::VALUE_NONE, 'Delete every fixture product, category and rewrite, the CMS pages e2e-cms and e2e-cms-blocks, the e2e CMS blocks, the cart fixtures (customers, coupon rule, board carts) and the fixture orders')
            ->addOption('magento-init-params', null, InputOption::VALUE_REQUIRED, 'Magento initialization parameters');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        try {
            $this->state->setAreaCode(Area::AREA_ADMINHTML);
        } catch (LocalizedException) {
            // Already set.
        }
        $this->storeManager->setCurrentStore(Store::ADMIN_CODE);
        try {
            if ($input->getOption('reset')) {
                $changed = $this->installer->reset();
                $output->writeln($changed === [] ? 'Nothing to reset.' : 'Reset: ' . implode(', ', $changed));
                return Command::SUCCESS;
            }
            $counts = $input->getOption('remove') ? $this->installer->remove() : $this->installer->install();
        } catch (LocalizedException $e) {
            $output->writeln('<error>' . $e->getMessage() . '</error>');
            return Command::FAILURE;
        }
        $outcomes = ['created', 'updated', 'unchanged', 'published', 'reset', 'deleted', 'missing'];
        $table = new Table($output);
        $table->setHeaders(array_merge(['kind'], $outcomes));
        foreach ($counts as $kind => $byOutcome) {
            $table->addRow(array_merge([$kind], array_map(fn (string $o): int => $byOutcome[$o] ?? 0, $outcomes)));
        }
        $table->render();
        return Command::SUCCESS;
    }
}
