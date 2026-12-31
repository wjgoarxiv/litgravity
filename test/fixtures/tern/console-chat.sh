#!/bin/sh
# Stands in for agy's chat with an input called what Tern calls its own: a chat style of Tern draws only that one.
esc=$(printf '\033')
send() { printf '%s_tsp;%s;%s%s\\' "$esc" "$1" "$2" "$esc"; }
send o '{"id":"s1","mode":"inline","chat":true}'
send f '{"sf":"s1","s":1,"ops":[["add","main","s1",null,{"id":"main","k":"col","c":[{"id":"a","k":"text","p":{"text":"hello"}}]}],["add","dock","s1",null,{"id":"dock","k":"col","c":[{"id":"editor","k":"col","p":{"role":"omp.editor"},"c":[{"id":"line","k":"row","p":{"role":"omp.composer.line"},"c":[{"id":"input","k":"text","p":{"text":"Ask"}}]}]}]}]]}'
exec sleep 600
