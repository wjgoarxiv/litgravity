#!/bin/sh
# Stands in for agy's chat in Tern with a job that ran in the background: Tern folds it to a dot above the input and moves what
# stands after it. The input is called what Tern calls its own, so every chat style draws it. With `bare` there is no job.
esc=$(printf '\033')
send() { printf '%s_tsp;%s;%s%s\\' "$esc" "$1" "$2" "$esc"; }
later() { LC_ALL=C date -v+"$1"M '+%a %H:%M' 2>/dev/null || LC_ALL=C date -d "+$1 minutes" '+%a %H:%M'; }
job='{"id":"act","k":"row","p":{"role":"omp.hud.activity"},"c":[]},{"id":"tray","k":"col","p":{"role":"omp.tray","quiet":true,"main":"idle"},"c":[{"id":"c1","k":"col","p":{"role":"omp.tray.card","item":"job","ref":"j1","status":"done","look":false},"c":[{"id":"c1h","k":"row","p":{"role":"omp.tray.head"},"c":[{"id":"c1n","k":"text","p":{"role":"omp.tray.name","text":"npm test"}}]}]}]},'
[ "$1" = bare ] && job=
input='{"id":"input","k":"text","p":{"text":"Ask"}},{"id":"context","k":"meter","p":{"role":"omp.composer.context","style":"bar","label":"26%","total":"1M","value":0.2588}},{"id":"limits","k":"status","c":[{"id":"five","k":"seg","p":{"spans":[{"t":"5h 12%","s":""}],"title":"Resets at '"$(later 135)"'"}},{"id":"week","k":"seg","p":{"spans":[{"t":"7d 34%","s":""}],"title":"Resets at '"$(later 4715)"'"}}]}'
send o '{"id":"s1","mode":"inline","chat":true}'
send f '{"sf":"s1","s":1,"ops":[["add","main","s1",null,{"id":"main","k":"col","c":[{"id":"a","k":"text","p":{"text":"hello"}}]}],["add","dock","s1",null,{"id":"dock","k":"col","c":['"$job"'{"id":"box","k":"col","c":[{"id":"editor","k":"col","p":{"role":"omp.editor"},"c":[{"id":"line","k":"row","p":{"role":"omp.composer.line"},"c":['"$input"']}]}]}]}]]}'
exec sleep 600
