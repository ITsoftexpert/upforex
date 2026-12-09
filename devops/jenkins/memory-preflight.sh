#!/usr/bin/env bash
set -Eeuo pipefail
[[ $(id -un) == jenkins ]]
need=2097152
available=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)
if (( available < 2359296 )); then
 command -v jcmd >/dev/null
 pid=$(systemctl show jenkins --property=MainPID --value)
 [[ $pid =~ ^[0-9]+$ && $pid -gt 1 ]]
 [[ $(cat "/proc/$pid/comm") == java ]]
 echo 'Returning unused Jenkins-controller heap to the OS; maximum heap and application runtimes are unchanged.'
 timeout 15 jcmd "$pid" VM.set_flag MinHeapFreeRatio 20 >/dev/null
 timeout 15 jcmd "$pid" VM.set_flag MaxHeapFreeRatio 40 >/dev/null
 for attempt in 1 2 3; do timeout 15 jcmd "$pid" GC.run >/dev/null; done
fi
for attempt in {1..10}; do
 available=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)
 if (( available >= need )); then echo "Available RAM preflight passed: $available KiB."; exit 0; fi
 sleep 1
done
echo 'STOP: at least 2048 MiB available RAM is required. No live app is changed.'
exit 1
