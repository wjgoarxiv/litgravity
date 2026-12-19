# LitGravity 참고 문서

<p align="right"><a href="./reference.md">English</a> · <b>한국어</b></p>

설치와 일상적인 사용은 [README](../README_ko-KR.md)에 있습니다.

## 설정과 작은 명령

`npx @litfamily/litgravity config`는 모든 설정을 지금 값, 고를 수 있는 값과 함께 보여 주며 아무것도 쓰지 않습니다.
`config <키>`는 하나를 보여 주고, `config <키> <값>`은 그 값을 바꾼 뒤 `KEY: value`를 출력합니다. 고를 수 없는 값이면
64로 끝나고 아무것도 바꾸지 않습니다. 값은 LitGravity 데이터 폴더의 `config.json`에 있습니다(`autoHandoff`만 폴더별).

| 키 | 값 (첫 값이 기본) | 하는 일 |
|---|---|---|
| `agentFile` | on, off | agy 전역 규칙 폴더의 LitGravity 규칙. off는 바로 지웁니다 |
| `autonomy` | zero-touch, ask | start-work 실행 방식: 아무에게도 묻지 않음, 또는 단계를 미뤄 두고 `lit approve`를 기다림 |
| `mark` | on, meta, off | LitGravity나 확장 엔진이 만드는 파일: 보이는 표시와 메타데이터, 메타데이터만, 둘 다 없음(터미널 배너는 이것과 무관) |
| `look` | on, still, off | 상태 카드가 움직임, 멈춘 그림, 한 줄 상태 표시줄 |
| `motion` | full, subtle, off | 카드 노을 움직임: full, subtle(느리게), off(정지) |
| `accent` | flame, cyan, violet, green, gold | 상태 표시줄과 카드의 강조 색 |
| `appearance` | auto, dark, light | 카드의 터미널 배경 판단: auto(COLORFGBG), dark, light(한 줄) |
| `glyphs` | auto, round, square | 상태 표시줄 알약과 게이지의 끝 모양 |
| `club` | on, off | `invite` 뒤의 클럽 모양 |
| `style` | default, eli5, eli5-ko, concise | 세션 시작에 넣는 출력 스타일(영어 ELI5, 한국어 ELI5, 간결, 없음) |
| `autoUpdate` | on, off | 세션 시작에 더 새 레지스트리 버전을 기록합니다. 업데이트는 설치 명령으로 합니다. off는 그 단계를 건너뜁니다 |
| `notice` | host-no | agy는 플러그인의 알림을 보여 주지 않습니다. 카드가 YOUR TURN으로 대신 알립니다 |
| `attribution` | host-no(확인 전) | agy가 공동 작성자 줄을 붙이는지 아직 모릅니다. lit-commit은 붙이지 않습니다 |
| `receiptGate` | shadow, off, enforce | 통과한 검사 없이 코드를 고친 뒤: 기록만, 또는 턴 끝을 잡음(최대 두 번) |
| `verifyNudge` | off, on | 코드를 고친 뒤 검사가 없으면 턴 끝을 한 번 잡음 |
| `autoHandoff` | off, 1-99 | 이 폴더: 컨텍스트가 그 퍼센트 이상인 첫 턴 끝에서 한 번 멈추고 인계 문서를 씀 |
| `permissionMode` | safe, balanced, yolo | agy 권한에 대해 LitGravity가 알려 주는 내용. agy 권한 규칙은 쓰지 않습니다 |

다른 명령:

- `prune [--json] [--root <폴더>]`(또는 프롬프트 전체가 `lit prune`): agy가 여기서 읽는 메모리·규칙 파일(`AGENTS.md`,
  `GEMINI.md`, `.agents/rules/`, `~/.gemini/GEMINI.md`, `~/.gemini/config/rules/`)을 읽기만 하는 보고서. 파일마다 토큰
  추정치, 저장소 경로를 되풀이할 뿐인 목록 줄, 나머지를 위한 A/B/C 확인을 보여 줍니다. 어떤 파일도 바꾸지 않습니다.
- `sessions [--json]`: 이 폴더에서 살아 있거나 기다리는 lit 대화를 최신 순으로, 실행과 목표와 함께 보여 줍니다. 7일 동안 쓰지 않은 세션 폴더는 다음 세션 시작에 보관 폴더로 옮겨지고, 지금 대화는 그대로 둡니다.
- `path`: 설치된 플러그인 폴더를 한 줄로 보여 줍니다. 설치되어 있지 않으면 설치 명령을 보여 주고 0이 아닌 코드로 끝납니다.
- `run -- <agy 인자>`: LitGravity가 설치된 뒤에 그 인자로 agy를 시작합니다. `--dry-run`은 명령만 보여 주고 아무것도 시작하지 않습니다.
- `invite @<github-id>`(또는 프롬프트 전체가 `lit invite @<id>`): 누가 초대했는지 이 컴퓨터에만 기록합니다. 첫 초대자가
  남습니다. 값 없이 쓰면 나눌 줄을 보여 줍니다. 아무 데도 보내지 않습니다.
- `public-read <https-url> [--json]`: lit-hijack의 보호된 가져오기로 공개 페이지 하나를 읽고 `PUBLIC_READ_PASS`와 본문,
  또는 본문 없이 `PUBLIC_READ_STOP: <상태>`(`auth-required`, `not-found`, `rate-limited`, `blocked`, `fetch-error`)를
  출력합니다. 종료 코드는 0, 멈춤은 2, 잘못된 입력은 64입니다.
- `workflow-check [--json]`: agy가 있는지, `run_workflow`와 `/goal`에 필요한 agy 1.5.10 이상인지, 에이전트, LitGravity
  설치 여부를 한 줄에 하나씩 보여 주며 아무것도 바꾸지 않습니다.
- `workflow-stage <main|research|loop> <단계> [--n N --total M --session ID]`: 카드 지도에 보이는 대화의 단계를
  옮깁니다. 모르는 단계면 쓸 수 있는 단계를 알려 줍니다.
- `evidence [--session ID] [--json]`: 카드와 같은 상태 파일에서 기준·증거, 보조 레인(10분 이상 조용한 경고 포함),
  게이트 결과를 읽기 전용으로 보여 줍니다.
- `extensions prune-versions`: agy는 확장마다 사본 하나만 두고 업데이트하면 옛 사본을 백업으로 옮기므로, 지울 것이
  없다고 말하고 아무것도 지우지 않습니다. 옛 사본은 `extensions prune-backups`로 지웁니다.
- `install --permission-mode safe|balanced|yolo`(또는 `--yolo`)는 고른 값을 저장하고, 다시 설치해도 유지합니다.
  `--yes`만으로는 아무것도 고르지 않습니다. LitGravity는 agy 권한 규칙을 쓰지 않습니다: balanced는 agy 설정에 허용
  규칙을 직접 넣으라고 알려 주고, yolo는 agy의 `--dangerously-skip-permissions` 플래그를 알려 줍니다. doctor가 지금
  값을 보여 줍니다.

스킬이 아닌 프롬프트 말:

- `lit check-back`은 저장된 상태(계획, 끝난 행, 다음 행, 보류한 단계, 열린 목표)에서 보고합니다. 그 턴에는 쓰기, 셸, 에이전트, 워크플로를 쓸 수 없고, 다음 프롬프트가 이를 풀어 줍니다. agy는 플러그인에 타이머를 주지 않으므로 돌아왔을 때 직접 입력합니다.
- `lit workflow <작업>`과 `lit ultracode <작업>`은 기본 루프를 돌리면서 모델에게 `run_workflow` 팬아웃을 제안하고 `yes`를 기다리게 합니다. 훅은 그 턴과, `yes`가 아닌 다음 프롬프트에서 `run_workflow`를 거절합니다. "the CI workflow is broken, lit" 같은 문장은 평범한 수정 요청입니다.
- `lit lane-finalize <이름>`은 결과를 잃은 이 대화의 해당 이름 레인 중 가장 오래된 활성 레인을 닫습니다. 레인이 30분 동안 조용하다는 메모가 이 말을 알려 줍니다.
- `lit-handoff auto on <퍼센트>`, `lit-handoff auto off`, `lit-handoff auto status`(또는 `config autoHandoff <1-99|off>`): 컨텍스트가 그 퍼센트 이상인 첫 턴 끝에서 한 번 멈추고 모델이 인계 문서를 쓰게 합니다. agy는 플러그인이 대화를 압축하게 두지 않으므로, 새 대화로 가져가는 것은 이 인계 문서입니다. 카드는 기준보다 5포인트 낮은 곳부터 경고합니다.
- 계획 이름 없는 `lit start`는 열린 계획이 하나뿐이면 그 계획을 시작합니다. 여럿이면 최신 순으로 나열하고 아무것도 시작하지 않습니다.
- `lit ui <작업>`은 말에서 모드(build, polish, audit, harden)를 읽습니다. audit 턴은 `.litgravity/`와 `evidence/` 밖에는 쓸 수 없습니다.

편집 뒤의 검사는 해당 사항이 없으면 모두 조용합니다.

- `receiptGate`: lit-loop, litwork, start-work 턴에서 코드를 고친 뒤 통과한 검사가 없으면, `shadow`(기본)는 경로 상태 옆의 영수증 파일에 기록만 하고 `enforce`는 검사 이름을 대며 턴 끝을 프롬프트당 최대 두 번 붙잡습니다. `run_command`에 `error`가 없으면 통과로 칩니다. agy의 PostToolUse에는 읽을 출력이 없기 때문입니다.
- `verifyNudge`(기본은 꺼짐)는 어느 세션이든 코드를 고친 뒤 검사가 없으면 턴 끝을 한 번 붙잡습니다.
- lit-loop, litwork, litgoal 턴에서 화면 파일(html, css, jsx, tsx, vue, svelte, astro)을 고치면, 그 뒤에 탐침이 깨끗이 돌았거나 답에 `Interface limitation: <이유>` 줄이 있을 때까지 턴 끝을 최대 두 번 붙잡습니다.
- lit 턴이 글 파일에 더한 문단과, 만든 docx, pptx, pdf 파일(3개까지, 파일당 8 MB)은 휴머나이저의 차단 규칙으로 훑습니다. 걸리면 다음 호출에서 알리고, 턴당 두 번이라는 기존 한도 안에서 합니다. 사용자가 직접 쓴 문단은 건드리지 않습니다.
- 편집 뒤 메모는 그 편집이 부른 검사(프로젝트의 코드 검사, 화면 탐침, 주석 점검)만 말하고, 1,500바이트쯤을 넘으면 한 줄 영수증으로 줄어듭니다. `plugin/references/glob-rules/`의 규칙 파일(`test-files.md`, Windows에서만 `windows-git-bash.md`)은 맞는 편집 뒤 대화당 한 번 메모에 합쳐집니다. 늘 켜져 있는 것은 없습니다.

계획과 목표:

- `plugin/skills/lit-plan/scripts/scaffold-plan.mjs <slug> [--reset [--force]] [--check]`는 템플릿으로 `plans/<slug>.md`를 쓰고 해시를 남깁니다. 있는 계획은 절대 바꾸지 않습니다. `--reset`은 손대지 않은 뼈대만 바꾸고, 고친 내용 위로는 `--reset --force`뿐입니다. 잠금 파일 `plans/.<slug>.lock`이 두 번째 쓰기를 거절합니다(종료 코드 75).
- `plugin/skills/litgoal/scripts/goal-record.mjs`에는 `unknown add|resolve`(열린 치명적 미확인 항목이 있으면 목표가 닫히지 않음), `evidence <기록> <cN> <파일> --inputs a,b`(입력마다 해시를 고정하고, 입력이 바뀌면 기준이 다시 열림), `native-worker "<조건>"`(붙여 넣을 `/goal` 줄만 출력하고 아무것도 시작하지 않음. agy에는 스크립트로 목표를 시작하는 알려진 방법이 없습니다)가 있습니다.
- `litgoal` 턴은 기록이 움직이는 동안 다시 붙잡히며, 첫 붙잡음부터 최대 8번 또는 30분입니다. 진전 없는 세 번 한도는 그대로이고, 멈추라는 말이 끝냅니다.
- 계획의 `Scope roots:` 줄은 그 줄이 적은 폴더에 실행 중 쓰기를 허락합니다(`/`, 홈, 홈 위쪽은 안 됩니다). 허락은 계획의 승인 해시에 묶여 있어서, 당신의 `yes` 뒤에 줄을 고치면 무효가 되고, 코드 펜스 안의 줄은 아무것도 허락하지 않습니다.
- 승인된 실행의 파일을 한 대화가 최근 2시간 안에 썼다면, 다른 대화는 읽기만 할 수 있습니다. 쓰기와 읽기 아닌 셸 명령은 PreToolUse에서 거절되고, 그 대화의 `lit cancel`과 시작은 한 문장과 함께 거절됩니다. 2시간 동안 조용하면 같은 계획의 시작이 실행을 넘겨받습니다. agy에는 세션 종료 이벤트가 없어서 "끝났다"는 침묵으로 읽습니다.

모든 가드 거절은 "Not a crash: LitGravity stopped this call on purpose"로 시작하므로, agy 자체의 오류 표시를 고장으로 오해하지 않습니다. `plugin/references/reader-contract.md`는 하위 에이전트 보고를 사용자에게 닿기 전에 어떻게 거르는지 설명합니다(agy에 하위 결과를 가로챌 훅이 없으므로 권고 형태입니다).

## 상태 표시줄

상태 표시줄은 프롬프트 아래 한 줄이고(256색이나 트루컬러 터미널에서는 카드, 아래 참고), LitFamily 상태 표시줄 모양을 따릅니다. `[🔥LIT v…]` 표시(트루컬러에서는 ` 🔥LIT v… ` 알약) 뒤의 모든 칸은 LitGravity의 불꽃 주황 한 가지 색입니다. 순서는 `model [effort] │ ctx [█▎░] 42%/1049k │ quota [▌░]28% ↻ 2h5m`이고, 그 뒤에 지금 도는 lit 경로를 이름과 시계로(처음 90초는 앞에 분홍 `IGNITED`가 붙습니다. 맨 앞의 표시가 LIT 배지 하나이고, 경로가 도는 동안에도 버전을 유지합니다), 그 경로가 지도에서 어디쯤인지를 보여 줍니다. litwork와 lit-loop는 열린 기준의 증거 파일을 읽어 PIN, RED, GREEN, VERIFY, REVIEW, RECORD 중 하나를, 계획과 start-work는 interview, plan, work, review, done 중 하나를 계획 행 수와 함께 보여 줍니다. lit-team은 레인을 보여 주고, agy가 함께 넘겨주는 비용, 백그라운드 작업, 브랜치, 제목이 이어집니다. 컨텍스트와 쿼터 게이지는 70%에서 노랑, 90%에서 빨강이 됩니다. 터미널이 좁으면 덧붙인 정보부터 빠지고 경로와 컨텍스트 게이지는 남습니다. `NO_COLOR`는 색을 끄고, `LITGRAVITY_HUD_ASCII=1`은 모든 기호를 ASCII로 바꿉니다. agy에 이미 다른 상태 표시줄이 있으면 설치기는 손대지 않습니다. `install --status-line --replace-status-line`을 쓰면 원래 값을 저장한 뒤 바꾸고, `uninstall`이 그 값을 되돌려 놓습니다.

256색이나 트루컬러의 어두운 터미널에서는 같은 내용을 더 넉넉하게 담은 테두리 카드가 됩니다(256색에서는 가장 가까운 색으로 똑같은 카드를 그립니다. 256색만 알리는 터미널, 예를 들어 기본 tmux는 이제 한 줄 대신 카드를 받습니다. macOS Terminal.app은 256색과 배경 정보 없음만 알리고 기본 프로필이 밝아서, `COLORFGBG`가 어두운 배경이라고 알리거나 `LITGRAVITY_HUD_COLOR=256`으로 요청하지 않으면 한 줄로 남습니다). 위쪽 테두리에는 마크, 시계가 달린 경로, 상태 낱말 하나(READY, 현재 단계, YOUR TURN, DONE, REVIEW, REWIND, ERROR)가 있습니다. 안쪽에는 줄이지 않은 단계 지도와 오른쪽 끝의 마지막 도구와 지난 시간, 목표나 계획의 게이지와 `next ▸`, 열을 맞춘 스레드와 레인, 경로의 스킬이 차례로 놓입니다. 아래쪽 테두리에는 모델, 컨텍스트와 쿼터 게이지와 초기화까지 남은 시간, 브랜치, 비용이 있습니다. 카드에는 버전이 없고, 한 줄 모양의 표시가 버전을 유지합니다. 테두리는 분홍에서 보라를 지나 LitGravity의 주황으로 물들고, 답을 기다릴 때는 호박색, 오류에서는 빨강이 됩니다. 모든 칸은 파일이나 agy가 넘겨준 값에서 읽고, 근거가 없는 칸은 비웁니다. 글자가 쓰지 않는 칸에는 반쯤 잠긴 해와 반짝이는 바다가 있습니다. 자리가 있으면 해는 세 줄이고, 없으면 한두 줄입니다. 해가 설 자리를 내려고 일하는 중과 기다리는 중 카드에서는 `next ▸` 뒤의 말을 앞부분만 남길 수 있습니다. YOUR TURN에서는 노을이 호박색이 되고, `lit adhd`에서는 무지개와 함께 색이 돕니다.

카드는 폭이 60칸 이상이고, 터미널이 높이를 알려 줄 때는 20줄 이상이어야 나옵니다. 24줄부터는 한 줄이 더 생겨 해가 온전히 보입니다. 레인이 있으면 카드가 더 커집니다. 창이 낮으면 레인보다 스킬을 먼저 숨기고, 실패했거나 막힌 레인은 숨기지 않습니다. 그 밖에는 간결한 한 줄입니다. 좁거나 낮은 창(노을 색은 그대로), `NO_COLOR`, 16색(`LITGRAVITY_HUD_COLOR=16`으로 고를 수 있고, `=256`은 256색 카드를 고릅니다), `LITGRAVITY_HUD_ASCII=1`, `COLORFGBG`가 밝은 배경이라고 알리는 터미널이 그렇습니다. 한 줄이 된 이유는 `litgravity doctor`가 알려 줍니다. doctor에 `status line form` 행(이 터미널에서 카드인지 한 줄인지와 이유, 예: `card needs 60x20, terminal is 50x15`), `status line` 행(설정 전에는 `install --scope user --status-line`이 설정을 쓸 때까지 agy가 스크립트를 실행하지 않음), `status line draws` 행(예시 payload를 그릴 수 있는지와 스크립트가 기록한 그리기 실패. 그 뒤 agy에는 브랜드만 보였고, 스크립트는 그 줄을 출력한 뒤 0으로 끝나 agy가 상태 표시줄을 끄지 않습니다)이 있습니다. 노을은 시계를 따라 200 ms 단위로 움직입니다. 바다 위로 반짝임이 흐르고, 별이 가끔 깜빡이고, 해의 틈이 내려갔다 올라옵니다. 해가 선 자리는 그대로입니다. agy가 줄을 다시 그리는 동안 움직이고, 다시 그리지 않으면 쉽니다. 다시 그리는 빈도는 agy가 정합니다. 매번 그 순간의 장면을 그리므로 빈도가 달라도 움직이는 속도는 같습니다.

알약과 게이지의 끝은 상태 표시줄, 카드, 설치기 어디서나 똑같이 둥글거나 똑같이 네모입니다. `LITGRAVITY_HUD_GLYPHS=round`(또는 `nerd`)는 둥근 끝을, `square`(또는 `basic`)는 네모난 끝을 고릅니다. `install --glyphs round`나 `update --glyphs square`는 같은 선택을 저장해 다음 세션부터, SSH에서도 그대로 씁니다. 그냥 다시 설치해도 선택은 남고, `--glyphs auto`가 선택을 지웁니다. 환경 변수가 먼저이고 저장한 선택이 그다음입니다. 둘 다 없거나 `auto`이면 Windows Terminal, VS Code, WezTerm, Ghostty, kitty에서는 둥글고, SSH로 접속한 창에서는 네모이며, 그 밖에는 Nerd Font가 깔려 있는지로 정합니다. 글꼴은 파일 이름만 하루에 한 번 봅니다.

`install`이나 `update`에 `--round`를 주면 아이콘 글꼴이 하나도 없을 때 글꼴 하나를 더합니다. 기호만 담은 Nerd Font v3.5.1(`SymbolsNerdFontMono-Regular.ttf`와 라이선스 파일)을 `~/Library/Fonts`에, Linux에서는 `${XDG_DATA_HOME:-~/.local/share}/fonts`에 넣습니다. 압축 파일과 두 파일의 SHA-256을 확인하고, 있던 파일은 덮어쓰지 않으며, 무엇이든 실패하면 글꼴 없이 설치를 마칩니다. `LITGRAVITY_ICON_FONT_SOURCE=<zip>`을 주면 그 압축 파일의 로컬 사본을 읽습니다. `uninstall`은 자기가 더한 파일이 그대로일 때만 지웁니다. 설치의 마지막 줄과 doctor 판정 바로 윗줄이 지금 상태를 알려 줍니다. `ROUND_ENDS: shown`은 상태 표시줄이 켜져 있고 둥근 끝을 저장했다는 뜻, `ready`는 이 터미널이 둥근 끝을 직접 그린다는 뜻, `check`는 아이콘 글꼴이 있지만 터미널이 그 글꼴을 쓰는지는 눈으로 봐야 안다는 뜻이고, `square`에는 이유와 고치는 방법 하나가 붙습니다. 상자가 보이면 터미널 글꼴을 온전한 Nerd Font로 바꾸거나, 기호 글꼴을 대체 글꼴로 더하거나(iTerm2 Non-ASCII Font, VS Code `terminal.integrated.fontFamily`, kitty `symbol_map`), `--glyphs square`를 저장하세요. Terminal.app에는 대체 글꼴 설정이 없어 온전한 Nerd Font가 필요합니다.

색이 꺼진 곳에서는 같은 줄이 다음처럼 평문으로 나옵니다.

```text
[LIT] | GF3.8 | ctx [#--] 42%/1049k | [LIT] . lit-loop 2:20 | [PIN] = RED . - GREEN . - VERIFY . - REVIEW . - RECORD .
```

몇몇 순간에는 줄의 모양이 바뀝니다. `lit adhd`가 경로일 때는 칸마다 색이 다른 느린 무지개가 됩니다. `lit-rewind`로 부르든, 스킬 이름을 그대로 치거나 `/` 뒤에 치든, 모델이 스스로 스킬을 불러오든 똑같습니다. 턴이 질문, 승인 요청, BLOCKED 보고로 끝나거나 목표가 결정을 기다리면, 줄이 호박색이 되고 다시 입력할 때까지 `⚠ YOUR TURN · <이유>`를 띄웁니다. `lit review work`가 도는 동안에는 다섯 레인(goal, qa, quality, security, context)이 보고하는 대로 레인마다 제 색과 판정 표시를 달고 나타나며, `2/5` 같은 수도 함께 보입니다. 경로가 도는 사이 계획이나 목표가 끝나면 `✦ DONE ✦`이 20초 동안 뜹니다. 같은 워크스페이스의 다른 대화는 `+2 running · 1 idle` 같은 수 하나로 보이고(줄이 좁으면 `+3 others`로 줄어듭니다), 각 대화의 훅이 남기는 작은 liveness 기록에서 읽습니다. 방금 끝난 start-work는 1분 동안 끝난 것으로 셉니다. agy는 줄을 다시 그리는 때를 스스로 정하므로 어떤 모양도 다시 그려지기를 기다려야 뜻이 통하는 일은 없습니다. 글자는 그대로 있고 노을만 다시 그릴 때 움직이며, `NO_COLOR`에서도 표시 글자는 평문으로 남습니다.

## 코딩 에이전트에게 설치 맡기기

아무 폴더에서 연 코딩 에이전트에 아래를 붙여 넣으세요.

```text
Google Antigravity CLI용 LitFamily 플러그인인 LitGravity를 설치해 줘.
공식 npm 패키지 @litfamily/litgravity만 쓰고 다른 출처는 더하지 마. 훅 승인, 신뢰, 로그인은 나 대신 하지 마.
1. Node.js 20 이상과 agy가 PATH에 있는지 확인해 (`agy --version`).
2. 미리 보기: npx --yes @litfamily/litgravity@latest install --dry-run --round --status-line
   무엇이 바뀌는지 보여 줘. FAIL로 끝난 미리 보기는 아무것도 바꾸지 않은 거야.
3. 아래를 기본값과 함께 나에게 물어봐.
   - 모두 기본값으로 할까? (그렇다면 5번 설치 줄 그대로)
   - 어디에서 쓸까? 기본값은 모든 프로젝트. 한 프로젝트에서만 쓰려면 그 폴더에서 모든 명령에 --scope project를 붙이고 --status-line은 빼.
   - agy 규칙 폴더에 짧은 규칙 파일을 더할까? 기본값은 예. 아니면 아래의 모든 install, update 명령에 --no-agent-file을 붙여. 아예 끄는 것은 나중에 내가 고를 수 있어: npx --yes @litfamily/litgravity@latest config agentFile off
   - agy 프롬프트 아래에 상태 표시줄을 보일까? 내가 보는 부분이고 둥근 끝도 여기에 나오며, --status-line을 줄 때만 켜져. 기본값은 예. agy에 이미 다른 상태 표시줄이 있으면 --status-line을 뺄지 --replace-status-line을 더할지 내가 골라(옛것은 저장되고 uninstall이 되돌려 놔).
   - 둥근 끝에 쓸 아이콘 글꼴을 더할까? --round는 아이콘 글꼴이 하나도 없을 때만 SymbolsNerdFontMono-Regular.ttf와 라이선스 파일을 macOS는 ~/Library/Fonts, Linux는 ~/.local/share/fonts($XDG_DATA_HOME이 있으면 $XDG_DATA_HOME/fonts)에 넣어. 공식 Nerd Fonts 릴리스에서 받아 SHA-256을 확인해. Windows에서는 아무것도 넣지 않아. 아니면 --round를 빼.
   - 파일을 만드는 LitFamily 확장 10개(문서, 슬라이드, 시트, 그림, 디자인, 영상 표지)를 wjgoarxiv-skills에서 더할까? 기본값은 아니요. 예라면 5번이 끝난 뒤 한 번 실행해: npx --yes @litfamily/litgravity@latest extensions install --all --yes
   - 둥근 끝과 네모난 끝은 나중에 고를 수 있어: npx --yes @litfamily/litgravity@latest update --yes --glyphs auto|round|square
4. 내 승인을 기다려.
5. 설치: npx --yes @litfamily/litgravity@latest install --yes --round --status-line
   나중에 업데이트할 때: npx --yes @litfamily/litgravity@latest update --yes --round
6. 확인: npx --yes @litfamily/litgravity@latest doctor
   마지막 줄이 "LitGravity: ready"로 시작해야 하고, 설치 출력에 ROUND_ENDS:로 시작하는 줄이 있어야 해. 실패한 단계가 있으면 그 줄을 보여 주고 멈춰.
7. 이것을 보여 주고 양쪽 끝이 둥근지 물어봐:  LIT 
   둥글면: npx --yes @litfamily/litgravity@latest update --yes --glyphs round
   상자로 보이면: npx --yes @litfamily/litgravity@latest update --yes --glyphs square
   거기서도 둥근 끝을 보려면 내가 터미널 글꼴을 온전한 Nerd Font로 바꾸거나 기호 글꼴을 대체 글꼴로 더해야 해(Terminal.app에는 대체 글꼴 설정이 없어).
   SSH나 휴대폰이면 둥글게 보일 때만 바꾸고 그대로 둬. 되돌리기: npx --yes @litfamily/litgravity@latest update --yes --glyphs auto
8. 무엇이 쓰였는지("Written:" 목록), 설치기가 거부한 것, 그리고 나만 할 수 있는 일을 알려 줘: agy가 열려 있으면 끄고 다시 시작하기, agy에 한 번 로그인하기. agy에서 승인을 기다리는 것은 없어.
```

## 확장을 손으로 설치하기

[README](../README_ko-KR.md#확장)에는 같은 네 단계를 대신 해 주는 `extensions` 명령이 있습니다.

직접 하고 싶다면 네 단계는 평범한 셸 줄입니다. wjgoarxiv-skills는 <https://github.com/wjgoarxiv/wjgoarxiv-skills>에 공개되어 있습니다. 저장소는 한 번만 클론하면 됩니다(`git clone https://github.com/wjgoarxiv/wjgoarxiv-skills`). 확장 하나는 네 줄로 설치합니다. agy를 쓰는 워크스페이스에서 zsh나 bash에 한 줄씩 붙여 넣고, `<id>`와 클론 경로는 직접 채웁니다.

```bash
find .agents/skills _agents/skills ~/.gemini/config/skills ~/.gemini/skills -maxdepth 2 -name SKILL.md -exec grep -l -E '^name: *"?<id>"? *$' {} + 2>/dev/null
if [ -e ~/.gemini/config/skills/<id> ] || [ -L ~/.gemini/config/skills/<id> ]; then b=~/.gemini/extension-backups/$(date +%Y%m%d-%H%M%S); mkdir -p "$b" && mv ~/.gemini/config/skills/<id> "$b/" && echo "moved to $b/<id>"; fi
mkdir -p ~/.gemini/config/skills && [ ! -e ~/.gemini/config/skills/<id> ] && cp -R "<path to your wjgoarxiv-skills clone>/variants/litgravity/<id>" ~/.gemini/config/skills/<id>
printf '{"id":"%s","source":"%s","variant":"litgravity","installed_at":"%s"}\n' <id> "<path to your wjgoarxiv-skills clone>/variants/litgravity/<id>" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > ~/.gemini/config/skills/<id>/.litfamily-extension.json
```

첫 줄은 살펴보기만 합니다. agy 1.5.6은 스킬을 이름으로 네 폴더에서 불러옵니다(워크스페이스의 `.agents/skills`와 `_agents/skills`, 그다음 `~/.gemini/config/skills`와 `~/.gemini/skills`). 이름이 같은 스킬이 둘이면 아무 말 없이 하나만 남기기 때문에, 첫 줄은 그 이름을 가진 스킬의 `SKILL.md`를 모두 출력하고 하나도 없으면 아무것도 출력하지 않습니다. 설치 폴더 바깥에서 나온 사본이 있으면 같은 방식으로 옮겨 둡니다. 둘째 줄은 이미 있는 사본을 통째로 `~/.gemini/extension-backups/` 아래 날짜 폴더로 옮깁니다. agy는 이 폴더를 읽지 않고, 사본 안에 둔 내 파일도 그대로 그곳에 남습니다. 셋째 줄은 비워 둔 자리에 확장을 복사하므로 옛 사본이 새 사본 안에 들어가거나 섞이지 않습니다. 넷째 줄은 사본 안에 작은 영수증 `.litfamily-extension.json`을 씁니다. id, 원본 폴더, 변형, 설치 시각이 들어갑니다.

한 워크스페이스에서만 쓰려면 첫 줄을 실행한 뒤 워크스페이스 루트에서 아래 세 줄을 실행합니다.

```bash
if [ -e .agents/skills/<id> ] || [ -L .agents/skills/<id> ]; then b=~/.gemini/extension-backups/$(date +%Y%m%d-%H%M%S)-project; mkdir -p "$b" && mv .agents/skills/<id> "$b/" && echo "moved to $b/<id>"; fi
mkdir -p .agents/skills && [ ! -e .agents/skills/<id> ] && cp -R "<path to your wjgoarxiv-skills clone>/variants/litgravity/<id>" .agents/skills/<id>
printf '{"id":"%s","source":"%s","variant":"litgravity","installed_at":"%s"}\n' <id> "<path to your wjgoarxiv-skills clone>/variants/litgravity/<id>" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > .agents/skills/<id>/.litfamily-extension.json
```

새 대화를 열거나 `/skills reload`를 입력하면 스킬이 `/<id>`로 답합니다. 업데이트할 때는 같은 줄을 다시 실행합니다. 옛 사본은 새 날짜 폴더로 옮겨지고 영수증은 새로 씁니다. 지우고 싶으면 둘째 줄만 실행합니다. 어떤 줄도 파일을 지우지 않으니, 필요 없어진 백업은 `~/.gemini/extension-backups/`에서 정리합니다(`extensions prune-backups`가 대신 해 줍니다).

`litgravity install`은 자기 플러그인 폴더에만 쓰므로, LitGravity를 업그레이드하거나 지워도 복사본은 그대로이고, 스텁(`litgravity:<id>`)과 복사본(`<id>`)은 이름이 겹치지 않습니다.

옮겨 간 스킬 아홉 개는 고정 엔진(`office`, `diagram`, `readme`, `sciviz`, `motion`)을 함께 가져갔고, `litgravity runtime`과 렌더가 통과할 때까지 영상 턴을 붙잡던 훅도 같이 옮겨 갔습니다. wjgoarxiv-skills의 agy용 사본은 엔진 설치 스크립트와 엔진 캐시를 따로 갖고 있고 검사도 명령으로 실행하므로, LitGravity 내부에 기대지 않고 동작합니다.

## 지금 agy가 막아 두는 것, 자세히

아래는 실제 설치에서 확인한 agy 1.4.3의 사실입니다. LitGravity는 이 한계 안에서 동작하고, 중요한 곳에서는 그렇다고 말합니다.

- **쓰기 전에 막을 수 없습니다.** agy의 PreToolUse 훅은 보이는 모든 호출에 결정을 내려야 하고, 빈 답은 거부로 읽히며, `allow`는 사용자의 승인 확인을 건너뛰게 할 수 있습니다. 그래서 LitGravity는 파일 쓰기와 셸 명령이 일어나기 전에는 건드리지 않습니다. lit-plan 턴에서 `plans/` 밖이 바뀌면, 그 파일을 사용자에게 알리고 그대로 두라고 모델에게 직후에 요청하고, 부정이나 완곡 표현이 겹겹이 쌓인 글은 쓰인 뒤에 보고합니다. 유일한 사전 차단은 lit-plan 턴에서 쓰기가 가능한 하위 에이전트입니다.
- **헤드리스 실행은 물어볼 수 없습니다.** `agy -p` 실행이 명령을 실행하거나 파일을 쓸 수 있는지는 계정의 agy 권한 설정에 달려 있습니다(1.4.3에서는 기본으로 둘 다 거부되었고, 1.5.20에서는 관리자의 설정에서 둘 다 실행되었습니다). 거부되면 그 거부가 실행을 빈 답으로 끝냅니다(JSON의 `denied_actions`에 나옵니다). 작업 공간 안의 `read_file`은 동작합니다. 스킬은 먼저 읽고, 필요한 권한을 적어 `BLOCKED`로 보고합니다. 스크립트로 쓰려면 agy 설정에 허용 규칙을 넣거나 `--dangerously-skip-permissions`를 쓰되, 위험은 직접 감수해야 합니다. 헤드리스 실행이 스킬 파일을 읽어야 한다면 프로젝트 범위 설치(`--scope project`)를 쓰세요. 같은 확인에서, 실제 경로가 작업 공간 밖에 있는 플러그인은 `read_file`이 거부되었습니다.
- **이미지 보기.** agy의 모델은 `read_file`로 PNG를 봅니다. 시각 스킬의 모든 확인 단계가 이것에 기대고 있으며, 프롬프트에 한 번도 나오지 않은 단어만 담긴 그림으로 확인했습니다.
- **Starter Quota.** 모델 호출은 모두 계정 할당량에서 차감됩니다. 그래서 테스트와 확인은 비용이 들지 않는 `agy plugin validate`와 `/hooks`, `/skills`, `/agents`를 쓰고, LitGravity를 만드는 동안 실제 호출은 몇 번에 그쳤습니다.
- **압축 이벤트도, 슬래시 명령 폴더도, 플러그인의 MCP 서버도 아직 없습니다.** `lit-handoff`가 `.litgravity/handoff/latest.md`를 쓰고 새 대화가 그곳을 안내받습니다. 명령 역할은 스킬이 합니다(`/litgravity:<스킬-id>`). `wikify`는 스킬 안의 스크립트 하위 명령으로 돌아갑니다.
- **lsp 도구가 없습니다.** `lsp`와 `lsp-setup` 스킬은 언어별 검사기를 명령줄에서 돌립니다.
- **`/goal`과 `run_workflow` (1.5.10).** agy의 `/goal`은 대화형 프롬프트에만 있고, 훅은 슬래시 명령을 칠 수 없습니다. 그래서 걸린 계획 목표는 LitGravity의 Stop 훅이 턴이 끝날 때마다(최대 7초) 확인하고, 답장은 붙여 넣을 `/goal <cond>` 한 줄을 줍니다. `run_workflow`는 에이전트를 부르는 Python 스크립트를 돌립니다(`agent`, `parallel`, `pipeline`, 에이전트마다 모델 등급, 따로 떨어진 복제본을 쓰는 `workspace="branch"`). `ultra-brainstorm`과 `lit team`이 이것을 쓰고, 워크플로 에이전트는 사용자에게 아무것도 묻지 못합니다.

## 자동 실행과 미뤄 둔 단계

승인된 계획의 start-work 실행은, 계획이 끝났다고 말할 때까지 Stop 훅이 몰고 갑니다. 전체 계약은 `plugin/skills/start-work/references/autopilot.md`에 있고, 여기는 짧게 줄인 것입니다.

- **닫기.** 모든 행이 체크되고 `## Done when`의 `check: \`<cmd>\`` 줄이 0으로 끝나면 한 줄을 남기고 닫힙니다. 검사는 평범한 테스트 명령이어야 합니다(`npm test`, `npm run <script>`, `node --test …`, `pytest`, `cargo test`, `go test`, `make test` 등). 셸 없이 돌고 20초에서 멈춥니다. Stop에 주어진 시간이 30초이고, 그중 7초를 목표 확인에 쓸 수 있기 때문입니다. 시간을 넘긴 검사는 "끝났다고 증명되지 않음"으로 남습니다. 아직 도는 하위 레인이 있으면 닫히지 않습니다. 레인은 `invoke_subagent`의 PreToolUse에서 열리고 그 호출이 돌아올 때 끝나며, 도는 레인은 레인 파일에서 빠지지 않습니다. 닫는 줄은 한 문장입니다. 따로 둔 단계가 셋 이하면 이름을 대고, 그보다 많으면 개수와 함께 `.litgravity/ledger/`를 가리킵니다.
- **밀기와 받은편지함.** 계획 상태가 그대로이면 최대 두 번 밀고, 받은편지함을 한 번 보여 준 뒤 조용히 있습니다. 새로 체크된 행, 새로 미뤄 둔 단계, 30분 동안 말이 없는 레인은 새 상태입니다.
- **행.** 행 아래 `BLOCKED: <필요한 것>`은 사용자의 답으로 풀 수 있다는 뜻이고, `IMPOSSIBLE: <이유>`는 어떤 답으로도 못 푼다는 뜻입니다. `WAITING-ON-USER:`로 시작하는 답장은 받은편지함을 부릅니다.
- **무확인 실행(직접 입력한 시작의 기본값).** LitGravity 데이터 폴더의 `config.json`에 `"autonomy": "zero-touch"` 또는 `"ask"`를 적으면 그 값이 이깁니다. `npx @litfamily/litgravity config autonomy ask`(또는 `zero-touch`)로 바꾸고, 값 없이 쓰면 지금 값을 보여 줍니다. 무확인 실행에서는 1행 전에 훅이 작업 폴더 파일의 복원 지점을 만들고(`.litgravity/snapshots.git`의 비공개 git 저장소, `.env*`, 키, `node_modules`, 5 MB 넘는 파일은 빠지고, 500 MB 또는 파일 5만 개를 넘는 작업 폴더에는 만들지 않습니다), 모델이 로컬 단계를 직접 실행하며, 거절 목록에 있는 것만 미뤄 둡니다. 거절 목록은 푸시, 태그, 게시, 버전 올림, 릴리스, 호스트 설정 쓰기, 기록을 바꾸는 git(`reset`, `clean`, `rebase`, `branch -D`, `stash drop`), 실행 헌장 밖의 커밋, 비밀 파일과 설정 파일, `.git` 안이나 작업 폴더와 임시 폴더 밖에 쓰기, 내려받은 것을 셸에 바로 넘기기, `sudo`입니다. 자격 증명을 출력하는 명령(`gh auth token`, `git credential fill`, `git var -l`, `printenv`, 인자 없는 `env` 등)은 ask 모드에서도 거절하며, 어떤 답으로도 실행되지 않습니다. 이런 단계는 "did not run"으로 기록하고 아무에게도 묻지 않습니다. 더 할 수 있는 행이 없으면 실행이 스스로 끝나며 보고서 하나를 냅니다: 끝낸 행, 남은 행과 이유, 직접 실행해 볼 수 있는 건너뛴 명령, 복원 명령(`node <플러그인 폴더>/hooks/lib/restore.mjs <실행 id> --workspace <폴더>`, `--exact`를 붙이면 실행이 만든 파일도 지웁니다). 다음 프롬프트는 평범한 프롬프트입니다. git이 없거나 복원 지점을 만들지 못하면 한 번 알리고 ask 모드로 실행합니다. agy는 `run_command`를 막을 수 없어서, 목록은 모델이 미뤄 둔 단계에 적용하고 모델의 지시문에 적어 둡니다. 모델이 미루지 않고 실행한 명령에는 복원 지점이 유일한 안전망입니다.
- **미뤄 둔 단계.** 모델은 허락되지 않은 단계를 실행하는 대신 `ledger-append.mjs --kind park --command "<cmd>" --cwd <dir>`를 적습니다. `[B]`는 로컬 단계(프로젝트 안의 새 파일과 폴더, 이름을 적은 파일의 `git add`), `[X]`는 그 밖의 전부입니다. 읽어 낼 수 없는 단계는 보류되고, 비밀 파일이나 agy 홈을 가리키는 단계는 거절됩니다. 미루는 줄은 어느 폴더에서 적어도 작업 폴더 루트의 기록에 닿습니다(`--workspace <root>`가 우선). 그냥 읽는 명령(`git -C <dir> log|show|diff|status|grep` 같은 것, 모든 인자가 작업 폴더 안)은 "미루지 말고 실행"이라는 답을 받고, 끝난 실행을 붙잡지 않습니다. `--ext-diff`나 `--textconv`가 붙은 git 읽기는 그냥 읽기로 치지 않습니다. 프로젝트 자체의 test, check, lint, build, typecheck 스크립트(`npm --prefix <package.json이 있는 폴더> <script>` 형태 포함)와 `node|bash|sh|zsh <프로젝트 안의 스크립트 파일>`도 "직접 실행"이라는 답을 받으므로, 모델이 직접 돌릴 수 있는 검사를 사용자에게 넘기지 않습니다. 배포·게시·버전 올림 스크립트, `-c`, 스크립트 없는 셸, 프로젝트 밖 폴더는 그대로 미룹니다. `package.json`에 적힌 다른 스크립트도 같은 답을 받습니다. 다만 이름이 배포처럼 생겼거나(publish, release, deploy, version, push, tag, bump), 스크립트 본문이나 `pre`/`post` 스크립트, `npm run`으로 부르는 스크립트(세 단계까지)가 게시·태그·푸시·버전 올림을 하면 미룹니다. 읽기만 하는 기다림 루프(`until grep -q done logs/run.log; do sleep 30; done`)와 `-u`, `-R`, `+<형식>`만 붙은 `date`도 그냥 읽기이고, 첫 `cd` 앞에서는 `;`로 읽기 명령을 이어도 됩니다(`date; cd src && ls`). 비밀값이 든 단계는 그 자리를 `[secret]`으로 바꿔 저장하고, "it carried a secret"이라는 이유로 보류하며, 절대 실행하지 않습니다. 받은편지함은 실행할 수 있는 단계에 번호를 매겨 단계 구분마다 8개까지 보여 주고, 폴더는 작업 폴더 루트와 다를 때만 적고, 답은 "Answer with one of:" 아래 한 줄에 하나씩 적고, 보류된 단계는 이유와 함께 한 줄로 셉니다. 보류된 단계는 `[B]`나 `[X]`의 상한에 들어가지 않습니다.
- **답.** `lit approve`는 보여 준 `[B]` 단계를 셸 없이 실행합니다. `lit approve x`는 정확히 이것만 입력했을 때 `[X]` 단계도 `/bin/sh`로 따로 묶인 프로세스 그룹에서 실행합니다. 둘 다 마지막 받은편지함이 보여 준 단계만 넣어 둔 순서대로(목록은 등급마다 최신 것부터 보여 줌) 실행하고, 단계마다 다시 확인하고, 25초 안에 멈춥니다. 실패한 단계는 같은 프롬프트에서 넣어 둔 뒤쪽 단계만 멈춰 세우고(그 단계들은 그대로 남습니다), 다른 단계는 계속 실행하며, 답장은 실패한 단계를 모두 밝힙니다. 답한 목록을 그린 뒤에 같은 종류의 단계가 더 들어왔거나 목록을 보여 준 지 30분이 넘었다면 아무것도 실행하지 않고 목록을 다시 보여 줍니다. 12시간 동안 다시 넣지 않은 단계는 목록에서 빠집니다. 넣어 둔 뒤에 단계가 가리키는 파일이 바뀌었거나 복사·이동·리디렉션 대상이 새로 생긴 단계는 실행하지 않고 빼며, 무엇을 뺐는지 알려 줍니다. 열린 실행이 없을 때 두 답과 `lit deny`는 아무것도 시작하지 않고 그렇다고 한 줄로 말합니다. `lit approve x`는 agy 자체의 승인 창 바깥에서 실행하고, 답장은 "ran N of M listed [X] steps"로 시작합니다. `npx @litfamily/litgravity inbox`는 각 답이 무엇을 실행할지 모델을 거치지 않고 훅이 가진 목록 그대로 보여 주므로, 모델이 옮겨 적은 받은편지함과 맞춰 볼 수 있습니다. `lit deny`는 몇 단계를 지웠는지 말하고, 같은 폴더의 같은 명령을 이번 실행 동안 거절합니다. `lit cancel`은 이 폴더나 그 위 폴더에서 찾은 열린 실행을 어느 대화의 것이든 닫고, 넣어 둔 단계는 실행하지 않고 지우며, LitGravity가 그 실행에 건 목표를 지웁니다(agy 자체의 `/goal`은 직접 `/goal clear`로 지웁니다). 무엇을 닫았는지, 또는 어디를 찾아봤는지 한 줄로 말합니다. `lit skip-row [N]`, `lit pause`, `lit resume`은 이름대로 합니다. `lit clear`는 보류된 단계까지 미뤄 둔 목록을 비우고 몇 개를 지웠는지 말하며, 아무것도 거절하지 않으므로 같은 단계를 다시 넣어 둘 수 있습니다. 한국어로도 됩니다: `lit 승인`, `lit 거절`, `lit 비우기`, `lit 멈춤`, `lit 재개`. 실행 상태 파일이 망가지면 어떤 답도 아무것도 실행하지 않습니다. 이때 `lit cancel`을 입력하면 그 실행이 끝나고, 망가진 파일은 옆에 `<conversation>.run.json.unreadable`로 남습니다.
- **실행 헌장.** `Run charter: commit on <branch> in <repo>`가 있으면 그 브랜치에 커밋할 수 있습니다. 작업 폴더 밖의 저장소여도 됩니다(`git -C <repo> add|commit`, 또는 `cd <repo> && …`). 다른 브랜치, amend, push, tag는 계속 미뤄지고, `-F` 메시지 파일은 그 저장소나 실행의 임시 폴더 안에 있어야 합니다. lit-plan이 질문한 뒤 당신의 `yes`나 `yes goal` 전에 이 줄이 바뀌면 효력이 없습니다.
- **agy 목표.** 목표는 `yes goal`이나, `goal: native` 줄이 있는 계획에 대한 `yes`로 걸리고, 조건은 스스로 끝납니다: `…, or the latest reply starts with WAITING-ON-USER:, or after 30 turns`.
- **agy가 허락하지 않는 것(BLOCKED).** PreToolUse가 판단을 건너뛸 수 없어서, 모델이 미뤄야 할 단계를 실행하는 것을 막지 못합니다. 미루기는 안내입니다. Stop의 글은 모델에게만 가므로, 받은편지함은 모델이 다시 적어 줘야 합니다. 어떤 훅도 `/goal`을 칠 수 없습니다.

**`lit` 없는 프롬프트의 힌트.** `lit`로 시작하지 않는 프롬프트에는 설치된 확장 가운데 맞을 만한 것(그림, 발표 자료, Word 문서, 모션)과 "none"을 적은 짧은 메모가 붙을 수 있습니다. 디버깅 같은 핵심 스킬은 `lit` 없이는 권하지 않고, 걸리는 규칙이 없거나 맞는 확장이 설치되어 있지 않으면 아무것도 붙이지 않습니다. 슬래시 명령에는 아무것도 붙지 않습니다.

## 스킬 계획, 목표 파일, adhd 커서

- **스킬 계획.** 활성화 메모는 경로의 주 스킬로 시작합니다. 그냥 `lit <task>`이면 lit-loop이고, 워크플로 경로(`lit plan`, `lit review`, `start-work`, `lit adhd`)는 자기 주 스킬을 그대로 씁니다. 작업에 쓰인 말이 맞는 스킬은 모두 동반 스킬로 붙습니다(계통도, 영상, 발표 자료, 웹 페이지, 그림, 다이어그램, 설명서, crucible 점검). 동반 스킬이 8개를 넘거나 메모가 3,000바이트를 넘으면 잘라 내고, 잘라 낸 것마다 이름과 이유를 적습니다. 거절한 결과물(결과물 낱말 앞의 부정), 따옴표 안의 결과물, 묻기만 한 결과물은 빠집니다. 계획에 오른 스킬은 하나씩 한 번 정리됩니다. 첫 파일 수정 전의 `Skills: <id> use` 줄이 메모에 담긴 핵심 단계를 따른다고 밝히거나(핵심 단계를 담는 스킬은 debugging, refactor, review-work, litresearch, structural-search, lit-humanizer, lit-crucible 일곱 개입니다), 모델이 SKILL.md를 읽거나, `SKIP <id>: <reason>`을 씁니다. Stop이 셋 중 하나도 찾지 못하면 턴을 한 번 붙잡고 그 스킬을 말합니다. `use`는 그중 review-work만 빼고 모두 정리합니다. review-work의 레인은 스킬 자체가 필요하기 때문입니다. review-work와 옮겨 간 스킬(여기에는 핵심 단계가 없습니다)은 여전히 읽기나 SKIP 줄이 필요합니다. 옮겨 간 스킬은 설치된 사본을 읽어야 칩니다(스텁 읽기는 세지 않습니다). 계획은 그 턴 동안 가고, 턴이 질문으로 끝났으면 답하는 턴까지 이어집니다. start-work 실행에는 이 확인이 걸리지 않습니다. `.agents/skills/<id>`와 `~/.gemini/config/skills/<id>` 어디에도 없는 확장은 설치하는 줄과 함께 보입니다. `lit +a +b <task>`는 추측 대신 적은 이름을 적은 순서대로 씁니다. 스킬이 아닌 이름은 메모와 함께 빠집니다.
- **목표 파일.** `.litgravity/goal/consent.json`은 물어본 조건을 2시간 동안 들고 있고, `owner.json`은 `yes goal`(또는 `goal: native` 계획에 대한 `yes`)에 따라 LitGravity가 건 목표를 적어 둡니다. 질문에는 물어본 대화가 찍히고, 그 대화에서만 답할 수 있습니다. `go`는 `yes`와 똑같이 답하고(`yes goal`로는 읽지 않습니다), 작업 폴더 안쪽 폴더에서 물은 질문에도 답합니다. 시작이 거절되면 질문은 그대로 남고, 기다리는 질문이 없을 때 `go`는 아무것도 시작하지 않고 입력할 계획을 알려 줍니다. 같은 답이 그 계획으로 start-work도 시작하고, 시작이 거절되면 목표도 걸지 않습니다. 확인 명령을 목표로 만들 수 없는 계획은 `Approve plan and start work? (yes / no)`로 묻습니다. lit-plan과 실행 경로(lit-loop, litwork, lit-hijack)의 질문만 목표를 걸 수 있고, 읽기 전용 스킬은 절대 걸지 않습니다. `lit cancel`과 달성된 확인은 `owner.json`을 지웁니다. 새 대화는 7일이 지났거나 계획이 사라진 기록을 지우고 한 번 알려 줍니다.
- **adhd 커서.** `lit adhd`는 폴더마다 작은 파일 하나를 LitGravity 상태 폴더 아래(`adhd/<hash>.cursor.json`)에 둡니다. 카드를 그린 시각, 이미 본 완료, 보여 준 할 일이 들어 있습니다. 기본 카드만 커서를 옮깁니다. 망가진 커서는 처음 보는 것으로 읽습니다.
