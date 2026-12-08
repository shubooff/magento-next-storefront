<?php
declare(strict_types=1);

namespace Shubo\DemoContent\Console\Command;

use Magento\Framework\App\Area;
use Magento\Framework\App\State;
use Magento\Framework\Exception\LocalizedException;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;
use Shubo\DemoContent\Model\Installer;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Helper\Table;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * `bin/magento shubo:demo-content:install [--reset]` (D-096): the demo shop's CMS content. Only with the demo
 * catalogue (Shubo_SampleCatalog), which it refers to; a shop's own setup never runs it.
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
        $this->setName('shubo:demo-content:install')
            ->setDescription('Installs the demo shop\'s CMS content (home page tree, storefront-* blocks, terms page). '
                . 'Keeps what an editor changed; safe to run again.')
            ->addOption('reset', null, InputOption::VALUE_NONE, 'Put back the demo content an editor changed (only what this command created)')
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
            $counts = $this->installer->install((bool) $input->getOption('reset'));
        } catch (LocalizedException $e) {
            $output->writeln('<error>' . $e->getMessage() . '</error>');
            return Command::FAILURE;
        }
        $outcomes = ['created', 'updated', 'unchanged', 'published', 'kept', 'deleted', 'missing'];
        $table = new Table($output);
        $table->setHeaders(array_merge(['kind'], $outcomes));
        foreach ($counts as $kind => $byOutcome) {
            $table->addRow(array_merge([$kind], array_map(fn (string $o): int => $byOutcome[$o] ?? 0, $outcomes)));
        }
        $table->render();
        if (($counts['cms block']['kept'] ?? 0) + ($counts['cms block tree']['kept'] ?? 0)
            + ($counts['home page tree']['kept'] ?? 0) + ($counts['cms page']['kept'] ?? 0) > 0) {
            $output->writeln('"kept": an editor changed it, or this command did not create it; --reset puts back only its own.');
        }
        if ($this->installer->missing() !== []) {
            $output->writeln('<comment>"missing": not found, so no tree was published on it: '
                . implode(', ', $this->installer->missing()) . '.</comment>');
        }
        return Command::SUCCESS;
    }
}
