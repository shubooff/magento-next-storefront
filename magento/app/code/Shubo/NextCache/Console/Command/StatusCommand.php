<?php
declare(strict_types=1);

namespace Shubo\NextCache\Console\Command;

use Shubo\NextCache\Model\Status;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Helper\Table;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * `bin/magento shubo:nextcache:status`: targets, queued tags, failures and suspensions.
 */
class StatusCommand extends Command
{
    public function __construct(private readonly Status $status)
    {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->setName('shubo:nextcache:status')
            ->setDescription('Shows the cache bridge\'s targets and what is waiting for them');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $status = $this->status->read();
        $output->writeln(sprintf('Bridge %s; %d tag(s) pending fan-out.', $status['enabled'] ? 'enabled' : 'disabled', $status['pending']));
        if ($status['targets'] === []) {
            $output->writeln('No target configured.');
            return Command::SUCCESS;
        }
        $table = new Table($output);
        $table->setHeaders(['Target', 'URL', 'State', 'Queued', 'Failures', 'Next attempt', 'Last success', 'Last error']);
        foreach ($status['targets'] as $row) {
            $table->addRow(array_values($row));
        }
        $table->render();
        return Command::SUCCESS;
    }
}
