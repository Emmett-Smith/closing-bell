#!/bin/bash
# engine/day.sh LABEL FILE START   reads one day's auction from START (share of the file) on -> raw/LABEL
set -o pipefail; cd "$(dirname "$0")/.."; B="https://emi.nasdaq.com/ITCH/Nasdaq%20ITCH"; D=raw/$1
[ -f $D/ok ] && exit 0
mkdir -p $D; [ -s $D/head.gz ] || curl -sf -r 0-3999999 "$B/$2" -o $D/head.gz
python3 engine/fetch.py "$B/$2" ${4:-10} $3 2>$D/net.log | nice ./engine/grab $D/head.gz $D 2>$D/log.txt
r=${PIPESTATUS[1]}; echo "== $1"; cat $D/log.txt; tail -1 $D/net.log; [ "$r" = 0 ] && touch $D/ok
