<?php
declare(strict_types=1);

namespace Shubo\NextCache\Console\Command;

use Shubo\NextCache\Model\Worker;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * `bin/magento shubo:nextcache:drain`: what cron runs every minute, or one pass with --once.
 */
class DrainCommand extends Command
{
    public function __construct(private readonly Worker $worker)
    {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->setName('shubo:nextcache:drain')
            ->setDescription('Delivers queued cache tags to the storefront targets (the cron worker)')
            ->addOption('max-runtime', null, InputOption::VALUE_REQUIRED, 'Seconds to keep ticking', '50')
            ->addOption('once', null, InputOption::VALUE_NONE, 'One pass, sending pending tags without the batching window')
            ->addOption('retry-now', null, InputOption::VALUE_NONE, 'Clear every target\'s back-off and suspension first');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $report = static function (string $line) use ($output): void {
            $output->writeln($line);
        };
        if ($input->getOption('retry-now')) {
            $this->worker->retryNow();
        }
        if ($input->getOption('once')) {
            if (!$this->worker->runOnce($report)) {
                $output->writeln('<comment>Another worker is running.</comment>');
            }
            return Command::SUCCESS;
        }
        if (!$this->worker->run(max(1, (int) $input->getOption('max-runtime')), $report)) {
            $output->writeln('<comment>Another worker is running.</comment>');
        }
        return Command::SUCCESS;
    }
}
