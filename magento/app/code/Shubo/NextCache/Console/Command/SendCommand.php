<?php
declare(strict_types=1);

namespace Shubo\NextCache\Console\Command;

use Shubo\NextCache\Model\Buffer;
use Shubo\NextCache\Model\Config;
use Shubo\NextCache\Model\TagRules;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * `bin/magento shubo:nextcache:send <tag…> | --all`: queues tags through the outbox; the worker sends them.
 */
class SendCommand extends Command
{
    public function __construct(
        private readonly Buffer $buffer,
        private readonly Config $config
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->setName('shubo:nextcache:send')
            ->setDescription('Queues cache tags (cat_p_12, cms_b_footer, gql_store_config_1, nav:default, ...) for the storefront')
            ->addArgument('tags', InputArgument::IS_ARRAY, 'Magento cache tags')
            ->addOption('all', null, InputOption::VALUE_NONE, 'Queue a full flush instead');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        if (!$this->config->isEnabled()) {
            $output->writeln('<error>The bridge is disabled (shubo_nextcache/general/enabled).</error>');
            return Command::FAILURE;
        }
        $tags = (array) $input->getArgument('tags');
        if ($input->getOption('all') === ($tags !== [])) {
            $output->writeln('<error>Give either tags or --all.</error>');
            return Command::INVALID;
        }
        if ($input->getOption('all')) {
            $this->buffer->addFlushAll();
            $output->writeln('Queued a full flush.');
            return Command::SUCCESS;
        }
        $rejected = array_values(array_filter($tags, static fn ($t): bool => $t === TagRules::FLUSH_ALL || !TagRules::accepts((string) $t)));
        if ($rejected !== []) {
            $output->writeln('<error>Not a tag the bridge forwards: ' . implode(', ', $rejected) . '</error>');
            return Command::INVALID;
        }
        $this->buffer->add($tags);
        $output->writeln(sprintf('Queued %d tag(s).', count(array_unique($tags))));
        return Command::SUCCESS;
    }
}
