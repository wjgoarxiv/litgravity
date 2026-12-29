#!/bin/sh
# Stands in for agy's chat in Tern: a surface with a transcript and an input that shows the context, the model and the limits.
esc=$(printf '\033')
send() { printf '%s_tsp;%s;%s%s\\' "$esc" "$1" "$2" "$esc"; }
send o '{"id":"s1","mode":"inline","chat":true}'
send f '{"sf":"s1","s":1,"ops":[["add","main","s1",null,{"id":"main","k":"col","c":[{"id":"a","k":"text","p":{"text":"hello"}}]}],["add","dock","s1",null,{"id":"dock","k":"col","c":[{"id":"context","k":"meter","p":{"role":"omp.composer.context","style":"bar","label":"26%","total":"1M","value":0.2588}},{"id":"input","k":"text","p":{"text":"Ask"}},{"id":"limits","k":"text","p":{"spans":[{"t":"5h ","s":""},{"t":"12%","s":""},{"t":"  7d 34%","s":""}]}}]}]]}'
exec sleep 600
