#!/bin/sh
# Stands in for agy's chat in Tern: a surface with a transcript and an input that shows the context, the model and the limits.
esc=$(printf '\033')
send() { printf '%s_tsp;%s;%s%s\\' "$esc" "$1" "$2" "$esc"; }
# The day and the time in so many minutes, as Tern writes them: `Sat 22:00`.
later() { LC_ALL=C date -v+"$1"M '+%a %H:%M' 2>/dev/null || LC_ALL=C date -d "+$1 minutes" '+%a %H:%M'; }
said='{"id":"a","k":"text","p":{"text":"hello"}}'
# SAID: the answer the chat closed with. USED: the percent of the context. THEN: the progress it reports after a turn.
[ -n "$SAID" ] && said='{"id":"a","k":"md","p":{"role":"omp.assistant","text":"'"$SAID"'"}}'
# With a program's name the chat is new: only the greeting stands in it.
[ -n "$1" ] && said='{"id":"a","k":"card","p":{"role":"omp.welcome"},"c":[{"id":"name","k":"text","p":{"role":"omp.welcome.wordmark","spans":[{"s":"strong","t":"'"$*"'"}]}}]}'
send o '{"id":"s1","mode":"inline","chat":true}'
send f '{"sf":"s1","s":1,"ops":[["add","main","s1",null,{"id":"main","k":"col","c":['"$said"']}],["add","dock","s1",null,{"id":"dock","k":"col","c":[{"id":"context","k":"meter","p":{"role":"omp.composer.context","style":"bar","label":"'"${USED:-26}"'%","total":"1M","value":0.2588}},{"id":"input","k":"text","p":{"text":"Ask"}},{"id":"limits","k":"status","c":[{"id":"five","k":"seg","p":{"spans":[{"t":"5h 12%","s":""}],"title":"Resets at '"$(later 130)"'"}},{"id":"week","k":"seg","p":{"spans":[{"t":"7d 34%","s":""}],"title":"'"$(later 4710)"'에 초기화"}}]}]}]]}'
if [ -n "$THEN" ]; then
  printf '\033]9;4;3\007'
  sleep 2
  printf '\033]9;4;%s\007' "$THEN"
fi
exec sleep 600
