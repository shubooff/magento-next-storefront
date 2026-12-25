#!/bin/sh
# The cron container's main process: Magento's cron, once a minute.
#
# The kernel ignores a SIGTERM that the first process of a container has no handler for, so the loop
# needs its own: without it every stop waited for Docker's limit and then killed the job (#714). On a
# stop no new run starts, and the one that runs ends first, with what it started in the background
# (a cron group with a process of its own, a queue consumer: it ends once its queue is empty).
# compose.yaml's stop_grace_period is the limit.

stopping=
pause=
trap 'stopping=1; [ -z "$pause" ] || kill "$pause" 2>/dev/null' TERM INT

while [ -z "$stopping" ]; do
  php bin/magento cron:run >> var/log/cron.log 2>&1 &
  run=$!
  # A signal ends `wait` early, so wait until the run itself has ended.
  while kill -0 "$run" 2>/dev/null; do wait "$run"; done
  [ -z "$stopping" ] || break
  sleep 60 &
  pause=$!
  [ -n "$stopping" ] || wait "$pause"
  pause=
done

while pgrep -f 'bin/magento (cron:run|queue:consumers:start)' >/dev/null; do sleep 1; done
