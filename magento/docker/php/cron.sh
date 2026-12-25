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
warm_up=
trap 'stopping=1; for one in $pause $warm_up; do kill "$one" 2>/dev/null; done' TERM INT

# On a server, the warm-up beside it (WARM_UP_SECONDS in its compose file; #706, D-236). It only reads, so a stop
# ends it at once.
if [ -n "${WARM_UP_SECONDS:-}" ]; then
  (
    now=
    trap '[ -z "$now" ] || kill "$now" 2>/dev/null; exit' TERM INT
    while true; do
      # First, because the web container starts beside this one.
      sleep "$WARM_UP_SECONDS" &
      now=$!
      wait "$now"
      php docker/php/warm-up.php >> var/log/warm-up.log 2>&1 &
      now=$!
      wait "$now"
    done
  ) &
  warm_up=$!
  # A stop between those two lines did not know it yet.
  [ -z "$stopping" ] || kill "$warm_up" 2>/dev/null
fi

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
