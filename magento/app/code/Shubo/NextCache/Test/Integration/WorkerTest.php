<?php
declare(strict_types=1);

namespace Shubo\NextCache\Test\Integration;

use Magento\Framework\App\ResourceConnection;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\NextCache\Model\Buffer;
use Shubo\NextCache\Model\Config;
use Shubo\NextCache\Model\ResourceModel\Outbox;
use Shubo\NextCache\Model\SendResult;
use Shubo\NextCache\Model\SenderInterface;
use Shubo\NextCache\Model\Signer;
use Shubo\NextCache\Model\Target;
use Shubo\NextCache\Model\VarnishPurger;
use Shubo\NextCache\Model\Worker;

/**
 * The outbox and the worker against the test database, with a recording sender (spec 08, section 9, check 4).
 */
class WorkerTest extends TestCase
{
    private const SECRET = 'integration-secret-0123456789abcdef0123456789';

    private FakeSender $sender;
    private Buffer $buffer;
    private Worker $worker;
    private Outbox $outbox;

    protected function setUp(): void
    {
        $om = Bootstrap::getObjectManager();
        $connection = $om->get(ResourceConnection::class)->getConnection();
        foreach ([Outbox::PENDING, Outbox::TARGET_TAG, Outbox::TARGET_STATE] as $table) {
            $connection->delete($connection->getTableName($table));
        }
        $config = $this->createStub(Config::class);
        $config->method('isEnabled')->willReturn(true);
        $config->method('targets')->willReturn(['primary' => new Target('primary', 'http://storefront.invalid/api/revalidate', self::SECRET)]);
        $config->method('windowMs')->willReturn(0);
        $config->method('collapseAfter')->willReturn(25);
        $config->method('maxTags')->willReturn(100);
        $config->method('flushAllMinInterval')->willReturn(300);
        $config->method('timeoutSeconds')->willReturn(5);
        $config->method('giveUpAfterSeconds')->willReturn(86400);
        $purger = $this->createStub(VarnishPurger::class);
        $purger->method('purge')->willReturn(true);

        $this->sender = new FakeSender();
        $this->outbox = $om->get(Outbox::class);
        $this->buffer = $om->create(Buffer::class, ['config' => $config, 'writeThrough' => true]);
        $this->worker = $om->create(Worker::class, ['config' => $config, 'sender' => $this->sender, 'purger' => $purger]);
    }

    public function testAFailingTargetKeepsEveryTagAndGetsThemWhenItReturns(): void
    {
        $this->buffer->add(['cat_p_1', 'BLOCK_HTML', 'cms_b_Footer']);
        $this->sender->status = 0;
        $this->worker->tick(0);

        self::assertCount(1, $this->sender->requests);
        $state = $this->outbox->state('primary');
        self::assertSame(1, (int) $state['fail_count']);
        self::assertGreaterThan(time(), (int) $state['next_attempt_at']);
        self::assertSame(2, $this->outbox->targetCount('primary'));

        // Changes keep arriving while it is down; nothing is sent before the back-off ends.
        $this->buffer->add(['cat_p_2']);
        $this->worker->tick(0);
        self::assertCount(1, $this->sender->requests);
        self::assertSame(3, $this->outbox->targetCount('primary'));

        $this->outbox->saveState('primary', ['next_attempt_at' => 0]);
        $this->sender->status = 200;
        $this->worker->tick(0);

        self::assertCount(2, $this->sender->requests);
        $retry = $this->sender->requests[1];
        $body = json_decode($retry['body'], true);
        self::assertEqualsCanonicalizing(['cat_p_1', 'cat_p_2', 'cms_b_footer'], $body['tags']);
        self::assertSame(['cms_b_footer'], $body['immediate']);
        self::assertSame($body['id'], $retry['headers']['X-Shubo-Delivery']);
        self::assertSame(
            Signer::sign(self::SECRET, (int) $retry['headers']['X-Shubo-Timestamp'], $retry['body']),
            $retry['headers']['X-Shubo-Signature']
        );
        self::assertSame(0, $this->outbox->targetCount('primary'));
        self::assertSame(0, (int) $this->outbox->state('primary')['fail_count']);
    }

    public function testARetryOfTheSameContentReusesItsDeliveryId(): void
    {
        $this->buffer->add(['cat_p_5']);
        $this->sender->status = 503;
        $this->worker->tick(0);
        $this->outbox->saveState('primary', ['next_attempt_at' => 0]);
        $this->worker->tick(0);

        self::assertCount(2, $this->sender->requests);
        self::assertSame(
            $this->sender->requests[0]['headers']['X-Shubo-Delivery'],
            $this->sender->requests[1]['headers']['X-Shubo-Delivery']
        );
        self::assertSame(2, json_decode($this->sender->requests[1]['body'], true)['attempt']);
    }

    public function testATagSavedAgainAfterAFailedAttemptGetsANewDeliveryId(): void
    {
        // The storefront may have invalidated and recorded the first ID although Magento saw a timeout;
        // reusing it for the newer change would be answered as a replay and the change lost.
        $this->buffer->add(['cat_p_6']);
        $this->sender->status = 0;
        $this->worker->tick(0);
        usleep(5000);
        $this->buffer->add(['cat_p_6']);
        $this->outbox->saveState('primary', ['next_attempt_at' => 0]);
        $this->sender->status = 200;
        $this->worker->tick(0);

        self::assertCount(2, $this->sender->requests);
        self::assertNotSame(
            $this->sender->requests[0]['headers']['X-Shubo-Delivery'],
            $this->sender->requests[1]['headers']['X-Shubo-Delivery']
        );
        self::assertSame(0, $this->outbox->targetCount('primary'));
    }

    public function testATagQueuedAgainDuringARequestStaysForTheNextOne(): void
    {
        $this->buffer->add(['cat_p_7']);
        $this->sender->status = 200;
        $this->sender->during = function (): void {
            usleep(2000);
            $this->buffer->add(['cat_p_7']);
            $this->outbox->fanOut((int) floor(microtime(true) * 1000), ['primary']);
        };
        $this->worker->tick(0);
        self::assertSame(1, $this->outbox->targetCount('primary'));
    }

    public function testABurstCollapsesAndAFullFlushReplacesEverything(): void
    {
        $this->buffer->add(array_map(static fn (int $i): string => 'cat_p_' . $i, range(1, 500)));
        $this->sender->status = 200;
        $this->worker->tick(0);
        $body = json_decode($this->sender->requests[0]['body'], true);
        self::assertSame(['cat_p'], $body['tags']);
        self::assertSame(500, $body['collapsed']['cat_p']);

        $this->buffer->add(['cms_p_3']);
        $this->buffer->addFlushAll();
        $this->worker->tick(0);
        $body = json_decode($this->sender->requests[1]['body'], true);
        self::assertSame('all', $body['mode']);
        self::assertSame(0, $this->outbox->targetCount('primary'));

        // A second flush inside five minutes waits.
        $this->buffer->addFlushAll();
        $this->worker->tick(0);
        self::assertCount(2, $this->sender->requests);
        self::assertSame(1, $this->outbox->targetCount('primary'));
    }
}

class FakeSender implements SenderInterface
{
    public int $status = 200;
    /** @var callable|null */
    public $during = null;
    /** @var array<int, array{url: string, body: string, headers: array<string, string>}> */
    public array $requests = [];

    public function post(string $url, string $body, array $headers, int $timeoutSeconds): SendResult
    {
        $this->requests[] = ['url' => $url, 'body' => $body, 'headers' => $headers];
        if ($this->during !== null) {
            ($this->during)();
        }
        return new SendResult($this->status, $this->status >= 200 && $this->status < 300 ? null : 'HTTP ' . $this->status);
    }
}
