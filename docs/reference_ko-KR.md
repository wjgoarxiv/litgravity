# LitGravity 참고 문서

<p align="right"><a href="./reference.md">English</a> · <b>한국어</b></p>

설치와 일상적인 사용은 [README](../README_ko-KR.md)에 있습니다. 이 문서에는 필요할 때 찾아볼 나머지 내용을 모았습니다.

- [설치, 자세히](#설치-자세히)
- [코딩 에이전트에게 설치 맡기기](#코딩-에이전트에게-설치-맡기기)
- [모든 명령과 쓰는 곳](#모든-명령과-쓰는-곳)
- [설정과 작은 명령](#설정과-작은-명령)
- [lit을 입력하는 모든 방법](#lit을-입력하는-모든-방법)
- [들어 있는 것](#들어-있는-것)
- [알아서 쓰는 스킬과 하위 에이전트](#알아서-쓰는-스킬과-하위-에이전트)
- [상태 표시줄](#상태-표시줄)
- [lit 한 턴이 도는 방식](#lit-한-턴이-도는-방식)
- [자리를 비운 사이 끝나는 start-work](#자리를-비운-사이-끝나는-start-work)
- [자동 실행과 미뤄 둔 단계](#자동-실행과-미뤄-둔-단계)
- [스킬 계획, 목표 파일, adhd 커서](#스킬-계획-목표-파일-adhd-커서)
- [지금 상황 보기](#지금-상황-보기)
- [확장](#확장)
- [확장을 손으로 설치하기](#확장을-손으로-설치하기)
- [지금 agy가 막아 두는 것, 자세히](#지금-agy가-막아-두는-것-자세히)
- [그림에 대하여](#그림에-대하여)

## 설치, 자세히

Node.js 20 이상과, 한 번 로그인해 둔 Antigravity CLI가 필요합니다. 아무 폴더에서 실행하세요. 깨진 곳이 없으면 확인 명령의 마지막 줄이 `LitGravity: ready`입니다.

```bash
npx @litfamily/litgravity@latest install
npx @litfamily/litgravity@latest doctor
```

나중에 업데이트할 때는 `npx @litfamily/litgravity@latest update`를 실행합니다. 매번 npm 레지스트리에 물어 찾은 버전을 알려 주고, 자기보다 오래된 사본을 다시 설치하지 않으며, PATH의 `litgravity`와 설치된 플러그인이 맞는지 한 줄로 말하고 끝납니다. 수명 주기 명령은 모두 [모든 명령과 쓰는 곳](#모든-명령과-쓰는-곳)에 있습니다. 코딩 에이전트에게 설치를 맡기려면 [이 프롬프트](#코딩-에이전트에게-설치-맡기기)를 붙여 넣으세요.

설치기는 먼저 쓸 위치를 모두 보여 주고, 복사 전후에 `agy plugin validate`로 플러그인을 검증합니다. agy는 플러그인의 훅, 스킬, 에이전트를 신뢰 단계 없이 불러오므로 따로 승인할 것이 없습니다. 기본값은 플러그인을 `~/.gemini/config/plugins/litgravity`에 복사하는 것이라 모든 프로젝트에서 LitGravity를 쓸 수 있습니다.

터미널에서는 설치기가 계획을 보여 주기 전에 질문을 하나 더 합니다. 대화창이 차오를 때 컨텍스트가 몇 퍼센트에서 LitGravity가 인계 문서를 쓰게 할지입니다. 질문 카드는 다이얼입니다. `←`와 `→`는 5포인트씩(끔, 그다음 10부터 95까지), `↑`와 `↓`는 1포인트씩 움직이고, 숫자를 치면 그 값이 되고, `o`는 끔이며, Enter는 다이얼이 보여 주는 값을 그대로 씁니다. 이전에 저장한 값, 없으면 끔에서 시작합니다. agy는 플러그인이 대화를 압축하게 두지 않으므로, 그 지점에서 다음 턴 끝을 한 번 멈춰 문서를 쓰게 하고, 새 대화를 여는 것은 사용자입니다. 새 대화가 그 문서로 이어서 시작합니다. 답은 `config.json`에 모든 프로젝트용으로 저장되고, 계획과 영수증에도 같은 줄이 나옵니다. `install`이나 `update`에 `--auto-handoff <1-99|off>`를 주면 카드 없이 답한 것이 됩니다. `--yes`, `--dry-run`, 터미널이 없는 셸, CI에서는 묻지도 않고 저장된 값도 바꾸지 않습니다. 저장된 값은 다른 저장된 선택처럼 uninstall 뒤에도 남습니다.

어느 퍼센트가 적용되는지는 먼저 맞는 것이 이깁니다. `LITGRAVITY_AUTO_HANDOFF=0`(끔), 그 폴더에서 친 `lit-handoff auto on <퍼센트>` 또는 `lit-handoff auto off`(친 끔은 하나의 선택이라 저장된 퍼센트보다 앞섭니다), 설치 때 저장한 퍼센트, 그다음 끔입니다. 훅, 상태 표시줄과 카드의 색, `doctor`, `lit-handoff auto status`, `config`가 모두 같은 방식으로 읽고, `doctor`는 그 값이 어디서 왔는지 알려 줍니다. 깨졌거나 심볼릭 링크이거나 16 KB를 넘는 `config.json`은 무시하고 `doctor`가 경고합니다.

agy에는 플러그인 마켓플레이스가 없습니다. 설치기가 유일한 경로입니다. 플러그인을 손으로 한 벌 더 복사하지 마세요. 두 벌이면 훅이 두 번 불러와지고, `doctor`가 그 사실을 알려 줍니다.

`npm install -g @litfamily/litgravity`는 agy에 아무것도 쓰지 않습니다. 설정도, 플러그인 등록도, 상태 표시줄도 없습니다. 설치 스크립트는 `npx @litfamily/litgravity@latest install` 한 줄만 출력하고, 새 npm은 그 줄을 숨길 수 있으므로 설치 줄은 직접 실행하세요.

`litgravity path`는 설치된 플러그인 폴더를 보여 줍니다. `litgravity run -- <agy 인자>`는 설치 뒤에 agy를 시작하고, `--dry-run`은 명령만 보여 준 뒤 아무것도 시작하지 않습니다.

### 설치 질문

터미널에서 설치하면 아래 질문이 차례로 나옵니다. Enter를 누르면 기본값을 고른 것이 됩니다.

| 질문 | Enter를 누르면 |
|---|---|
| **자동 인계 메모.** 채팅이 얼마나 차면 다음 대화를 위한 메모를 쓸지 | 화면에 보이는 숫자를 그대로 둡니다. 처음에는 꺼져 있고, 저장한 값이 있으면 그 값입니다. 40에서 시작하면 무난합니다. agy는 이 수치를 상태 표시줄에만 알려 주므로, [상태 표시줄](#상태-표시줄)이 켜져 있을 때만 그 시점에 메모를 씁니다 |
| **Install(설치).** LitGravity를 agy 플러그인 폴더에 복사할지 | **아니요.** `Nothing installed.`를 출력하고 끝납니다. `y`를 누르세요 |
| **Global rule(전역 규칙).** agy 규칙 폴더에 짧은 LitGravity 규칙 파일을 넣을지. 파일이 없거나 바꿔야 할 때 묻습니다 | **아니요.** 이 답은 저장되어 다음 설치부터 묻지 않습니다. `npx @litfamily/litgravity@latest config agentFile on`으로 켤 수 있습니다 |
| **확장.** LitFamily 스킬 17개를 더할지 | **아니요.** 이 답을 기억합니다. 나중에 쓸 명령은 [확장](#확장)에 있습니다 |
| **Tern.** Tern 앱에 LIT 카드를 넣을지. Tern을 찾았을 때 묻습니다 | **아니요.** 이 답을 기억합니다. 나중에 `npx @litfamily/litgravity@latest tern install`로 넣을 수 있습니다 |

상태 표시줄은 묻지 않습니다. 켜려면 설치 명령 끝에 `--status-line`을 붙이세요. [아이콘 글꼴](#칸-하나하나)도 묻지 않고 넣으며, macOS와 Linux에서 아이콘 글꼴이 하나도 없을 때만 넣습니다.

### 설치 옵션

| 옵션 | 하는 일 |
|---|---|
| `--scope project` | 한 프로젝트의 `./.agents/plugins/litgravity`에만 복사합니다 |
| `--dry-run` | 미리 보기만 하고 아무것도 쓰지 않습니다 |
| `--yes` | 터미널 없는 셸(에이전트, CI)은 미리 보기만 하는데, 이때도 설치합니다 |
| `--no-agent-file` | 전역 규칙 파일을 한 번만 건너뜁니다 |
| `--status-line` | 백업 뒤 agy 사용자 설정에 선택형 상태 표시줄을 더합니다 |
| `--permission-mode safe\|balanced\|yolo` | agy 권한에 대해 LitGravity가 알려 주는 내용을 저장합니다(`--yolo`는 `yolo`의 줄임). agy 권한 규칙은 쓰지 않고, 다시 설치해도 고른 값이 남습니다 |
| `--agent` | 코딩 에이전트용 설치 안내만 출력합니다 |

사용자 범위 설치는 `~/.gemini/config/rules/litgravity.md`에 LitGravity 전용 규칙 파일 하나를 남깁니다. agy가 매 세션 시작에 그 폴더를 읽기 때문입니다. 규칙은 일부러 짧게(lit 호출어, 계획과 핸드오프의 위치, 릴리스 동결) 두어서 어떤 스킬이 뜨기 전에 기본 규칙이 서도록 합니다. 대화형 설치는 먼저 묻고 No라고 답하면 규칙을 끈 채로 저장하며, `--yes`는 규칙을 더합니다. 나중에 끄거나 프로젝트 블록을 넣는 명령은 [수명 주기 표](#모든-명령과-쓰는-곳)에 있습니다.

`doctor`는 설치된 사본, 검증 결과, 훅 이벤트 6개와 각 훅 스크립트의 실행 확인, 전역 규칙 파일, 스킬과 에이전트 전체, 확장과 그 설치 명령, 남아 있는 옛 엔진 캐시나 잘못 놓인 보관 사본, 스킬이 부르는 호스트 프로그램을 보여 줍니다.

`install`, `doctor`, `help`는 맨 위에 신스웨이브 LIT 마크를 터미널 폭에 맞춰 그립니다. 256색이 안 되는 터미널(`NO_COLOR`, `TERM=dumb`, 16색 터미널)에서는 같은 그림을 색 없이 그립니다. 파이프, CI 로그, 에이전트의 도구 호출, 24칸보다 좁은 터미널에서는 `LIT · antigravity` 한 줄로 줄어들고, `install`과 `doctor`는 코딩 에이전트에게 안내 명령을 알려 주는 한 줄을 더합니다.

40칸 12줄 이상인 터미널 창에서는 `install`과 `uninstall`이 LIT 마크 아래에 계획, 질문, 진행 단계, 결과를 카드로 보여 줍니다. 질문 카드는 몇 번째 질문인지(`LIT 1/2`) 알려 주고, 예라고 하면 무엇을 하고 아니요라고 하면 무엇을 그대로 두는지 한 문장으로 말하며, 기본값인 No를 표시합니다. `y`나 `n`을 누르면 바로 답이 되고, 화살표 키나 Tab으로 옮긴 뒤 Enter를 눌러도 됩니다. Esc는 아무 답도 하지 않고, Ctrl+C는 설치를 멈춥니다. 답은 한 줄로 접히고, 설치 단계는 카드 하나에서 차례로 체크되며, 마지막 카드가 설치한 것, 설정, 다음 할 일을 알려 줍니다. 버튼과 알약은 [상태 표시줄](#상태-표시줄)이 둥근 곳에서 똑같이 둥급니다. `NO_COLOR`를 설정하면 색 없는 카드가, UTF-8이 아닌 로캘에서는 ASCII 카드가 나옵니다. `--yes`, `--dry-run`, `TERM=dumb`, `LITGRAVITY_AGENT_FILE`을 쓰거나 파이프, CI에서 실행하면 같은 내용이 일반 텍스트로 나옵니다.

설치기는 프로젝트 바깥 몇 군데에 파일을 쓰고, 그 위치는 아래 그림에 있습니다. 목적지가 심볼릭 링크이거나, 다른 데서 온 폴더이거나, 직접 고친 사본이면 `No files written.`을 남기고 멈춥니다. 문제가 없으면 플러그인을 복사하고 규칙 파일과 작은 영수증을 씁니다. LitGravity가 디스크에 남기는 나머지는 대화가 나중에 쓰고, 설치한 확장은 설치기가 바꾸지 않습니다(확장 폴더는 `extensions check`에 보여 줄 것이 있는지 한 번 읽기만 합니다).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/litgravity/diagrams/install-map.ko.dark.png">
    <img src="./assets/litgravity/diagrams/install-map.ko.light.png" width="900" alt="litgravity install의 흐름도. 계획을 출력한 뒤 목적지 상태를 확인한다. 심볼릭 링크, 남의 것, 수정본이면 No files written.을 남기고 멈추며, 수정본에는 saved/로 옮기는 명령을 안내한다. 새것이거나 LitGravity 사본이면 agy plugin validate로 검증하고, 플러그인을 ~/.gemini/config/plugins/litgravity(프로젝트 범위는 ./.agents/plugins/litgravity)에 복사한 뒤 다시 검증한다. 마지막 단계는 전역 규칙 파일 ~/.gemini/config/rules/litgravity.md를 쓰고, ~/.local/share/litgravity/ 아래에 receipt.json, backups/, saved/를 두고, --status-line일 때만 ~/.gemini/antigravity-cli/settings.json을 바꾼다. 아래 두 띠: 대화가 나중에 쓰는 곳(~/.local/state/litgravity/, plans/, ledger·handoff·goals가 든 .litgravity/)과 설치기가 건드리지 않는 곳(직접 복사한 확장 ~/.gemini/config/skills/<id>, agy 자격 증명 파일).">
  </picture>
</p>

<p align="center"><img src="./assets/litgravity/install-doctor.webp" width="960" alt="doctor 명령의 마지막 부분. handoff, wikify, checker inventory, browser 확인이 PASS이고, 상태 표시줄에 관한 INFO 두 줄과 ROUND_ENDS 줄이 이어진 뒤 LitGravity: ready로 끝납니다." /></p>

### 설치 화면

`npx @litfamily/litgravity@latest install`은 LIT 마크로 시작해 쓸 위치를 모두 보여 준 뒤, 한 번에 질문 하나씩 묻고 기본값은 No입니다. 마지막에는 확장 묶음을 더할지 y/N으로 한 번 더 묻습니다. `doctor`는 확인마다 한 줄을 출력합니다. 아래 두 그림은 이 저장소의 agy 테스트 대역으로 갈무리했으므로, 그림 속 agy 버전과 검증 결과는 그 대역이 낸 값입니다.

<table>
<tr><td valign="top"><img src="./assets/litgravity/showcase/install-plan.webp" width="860" alt="신스웨이브 LIT 마크, 호스트·범위·플러그인 폴더·에이전트 파일·영수증·검증·승인을 나열한 설치 계획, 그리고 Yes와 No(기본값)가 있는 첫 질문." /><br /><b>install</b> · 계획을 보여 주고 질문 하나</td></tr>
<tr><td valign="top"><img src="./assets/litgravity/showcase/install-done.webp" width="860" alt="설치기의 마지막 카드. 무엇을 설치하고 확인했는지, 저장된 설정, 그다음에 실행할 명령이 차례로 적혀 있습니다. 그 아래 LIT EXT 카드가 LitFamily 확장 17개를 더할지 묻고 기본값은 No입니다." /><br /><b>install</b> · 무엇을 썼는지, 그다음 확장 질문</td></tr>
</table>

### 앱과 원격 제어

LitGravity는 agy용 플러그인 하나이고 별도의 앱 판은 없습니다. agy remote-control(웹, 모바일)과 Antigravity 편집기에서 이 복사본이 동작하는지는 확인하지 않았으므로, 동작한다고 적지 않습니다. 옵션은 터미널에서 `npx @litfamily/litgravity config`로 바꿉니다. `config look still`은 상태 카드를 멈춘 채 두고 `config look off`는 한 줄만 보여 주며, 둘 다 agy 테마를 쓰지 않습니다. 아직 확인하지 않은 것: 웹, 휴대폰, 편집기에서 연 대화가 플러그인의 훅을 불러오는지입니다.

## 코딩 에이전트에게 설치 맡기기

아무 폴더에서 연 코딩 에이전트에 아래를 붙여 넣으세요.

```text
Google Antigravity CLI용 LitFamily 플러그인인 LitGravity를 설치해 줘.
공식 npm 패키지 @litfamily/litgravity만 쓰고 다른 출처는 더하지 마. 다만 아래 확장 묶음은 그 질문에 내가 분명히 예라고 한 뒤에 github.com/wjgoarxiv/wjgoarxiv-skills에서 받아도 돼. 훅 승인, 신뢰, 로그인은 나 대신 하지 마.
1. Node.js 20 이상과 agy가 PATH에 있는지 확인해 (`agy --version`).
2. 미리 보기: npx --yes @litfamily/litgravity@latest install --dry-run --status-line
   무엇이 바뀌는지 보여 줘. FAIL로 끝난 미리 보기는 아무것도 바꾸지 않은 거야.
3. 아래를 기본값과 함께 나에게 물어봐.
   - 모두 기본값으로 할까? (그렇다면 5번 설치 줄 그대로)
   - 어디에서 쓸까? 기본값은 모든 프로젝트. 한 프로젝트에서만 쓰려면 그 폴더에서 모든 명령에 --scope project를 붙이고 --status-line은 빼.
   - agy 규칙 폴더에 짧은 규칙 파일을 더할까? 기본값은 예. 아니면 아래의 모든 install, update 명령에 --no-agent-file을 붙여. 아예 끄는 것은 나중에 내가 고를 수 있어: npx --yes @litfamily/litgravity@latest config agentFile off
   - agy 프롬프트 아래에 상태 표시줄을 보일까? 내가 보는 부분이고 둥근 끝도 여기에 나오며, --status-line을 줄 때만 켜져. 기본값은 예. agy에 이미 다른 상태 표시줄이 있으면 --status-line을 뺄지 --replace-status-line을 더할지 내가 골라(옛것은 저장되고 uninstall이 되돌려 놔).
   - 대화창이 차오르면 컨텍스트가 몇 퍼센트일 때 LitGravity가 인계 문서를 쓰게 할까? 기본값은 끔이고 40이 무난한 시작이야. agy는 플러그인이 대화를 압축하게 두지 않으니 기록을 쓴 뒤에는 내가 새 대화를 열어. 숫자를 주려면 아래의 모든 install, update 명령에 --auto-handoff <퍼센트>를 붙여. 모든 프로젝트에 저장되고, 나중에 내가 바꿀 수 있어: npx --yes @litfamily/litgravity@latest config autoHandoffDefault <1-99|off>
   - LitFamily 확장 17개(문서, 슬라이드, 통합 문서, 그림, 웹 인터페이스, 표지와 영상, 3D 장면을 만드는 스킬)를 github.com/wjgoarxiv/wjgoarxiv-skills에서 더할까? 기본값은 아니요. 대답이 없거나 "모두 기본값"이면 아니요야: 아무것도 설치하지 말고 그것에 대해 더 말하지도 마. 4번의 승인이나 설치의 --yes는 이것에 대한 예가 아니야. 3D 장면을 렌더링하려면 Blender가 필요하고, 이 묶음은 그것을 설치하지 않아. 분명히 예라고 할 때만, 그리고 5번이 끝난 뒤에만 실행해: npx --yes @litfamily/litgravity@latest extensions install --all --yes
   - 나에게 Tern 앱이 있을 때만: Tern의 agy 채팅 안에서 상태, 단계, 계획, 도우미, 모델, 마지막에 한 말을 보여 주는 LIT 카드와 상태 표시줄을 더할까? 기본값은 아니요. 설치의 --yes는 이것에 대한 예가 아니야. 분명히 예라고 할 때만, 그리고 5번이 끝난 뒤에만 실행해: npx --yes @litfamily/litgravity@latest tern install --yes
4. 내 승인을 기다려.
5. 설치: npx --yes @litfamily/litgravity@latest install --yes --status-line
   설치는 아이콘 글꼴이 하나도 없을 때만 SymbolsNerdFontMono-Regular.ttf와 라이선스 파일(Nerd Fonts v3.5.1, 기호만)을 macOS는 ~/Library/Fonts, Linux는 ~/.local/share/fonts($XDG_DATA_HOME이 있으면 $XDG_DATA_HOME/fonts)에 묻지 않고 함께 넣어. 공식 Nerd Fonts 릴리스에서 받아 SHA-256을 확인해. Windows에서는 아무것도 넣지 않아. 내려받기가 실패하면 그 사실을 한 줄로 알리고 설치는 그대로 성공해.
   나중에 업데이트할 때: npx --yes @litfamily/litgravity@latest update --yes
6. 확인: npx --yes @litfamily/litgravity@latest doctor
   마지막 줄이 "LitGravity: ready"로 시작해야 하고, 설치 출력에 ROUND_ENDS:로 시작하는 줄이 있어야 해. 실패한 단계가 있으면 그 줄을 보여 주고 멈춰.
7. 이것을 보여 주고 양쪽 끝이 둥근지 물어봐:  LIT 
   상자로 보이면 터미널이 그 글꼴을 쓰지 않는 거야. 내가 터미널 글꼴을 온전한 Nerd Font로 바꾸거나 기호 글꼴을 대체 글꼴로 더해야 해(iTerm2 Non-ASCII Font, VS Code terminal.integrated.fontFamily, kitty symbol_map. Terminal.app에는 대체 글꼴 설정이 없어).
   SSH나 휴대폰에서는 상태 표시줄이 끝 모양 없이 평평한 칸으로 그려져.
8. 무엇이 쓰였는지("Written:" 목록), 설치기가 거부한 것, 그리고 나만 할 수 있는 일을 알려 줘: agy가 열려 있으면 끄고 다시 시작하기, agy에 한 번 로그인하기. agy에서 승인을 기다리는 것은 없어.
```

## 모든 명령과 쓰는 곳

수명 주기 명령은 모두 `--dry-run`으로 먼저 미리 볼 수 있고, 훅이 하나 깨져도 대화는 계속됩니다. 대화가 프로젝트에 만든 파일(`plans/`, `.litgravity/`)은 그대로 남습니다.

| 작업 | 명령 |
|---|---|
| 설치 | `npx @litfamily/litgravity@latest install` |
| 업데이트 | `npx @litfamily/litgravity@latest update` (레지스트리에 묻고, 검증하고 그 자리에서 교체하며 설정은 그대로) |
| 모든 설정 | `npx @litfamily/litgravity config` (각 값과 고를 수 있는 값을 보여 주고 아무것도 쓰지 않음. `config <키> <값>`은 하나를 바꿈) |
| 모든 프로젝트의 인계 퍼센트 | `npx @litfamily/litgravity config autoHandoffDefault 40` (또는 `off`. 폴더에서 친 `lit-handoff auto` 설정이 앞섭니다) |
| 전역 규칙 끄기/켜기 | `npx @litfamily/litgravity config agentFile off` (또는 `on`) |
| start-work 실행 방식: 묻지 않음, 또는 미뤄 두고 묻기 | `npx @litfamily/litgravity config autonomy zero-touch` (또는 `ask`, 값 없이 쓰면 지금 값을 보여 줌) |
| 프로젝트 블록 | `npx @litfamily/litgravity agent-file project --dir <경로>` (저장소의 `AGENTS.md`에 표시된 블록만 씀) |
| 확인 | `npx @litfamily/litgravity@latest doctor` |
| 확장 | `npx @litfamily/litgravity extensions list` (그다음 `install`, `update`, `remove`, `check`, `prune-backups`) |
| Tern의 LIT 카드 | `npx @litfamily/litgravity tern install` (그다음 `status`, `remove`. [Tern의 LIT 카드](#tern의-lit-카드) 참고) |
| 제거 | `npx @litfamily/litgravity uninstall --yes` |

설치기는 자기 플러그인 폴더, 데이터 디렉터리, 규칙 파일, 그리고 요청했을 때 상태 표시줄 키와 설치가 더하는 아이콘 글꼴 파일만 쓰며, agy 자격 증명 파일은 읽지 않습니다.

명령 몇 개는 읽기만 하거나 LitGravity 자신의 폴더 밖에는 아무것도 쓰지 않습니다. 하나씩 자세한 내용은 [설정과 작은 명령](#설정과-작은-명령)에 있습니다.

- `why "<프롬프트>"`는 그 프롬프트가 탈 경로를 보여 줍니다. `inbox`는 이 폴더의 start-work 실행이 보류한 것을 훅이 가진 파일 그대로 보여 줍니다. `evidence`는 열린 목표의 기준, 도우미 레인, 게이트를 보여 줍니다. `sessions`는 이 폴더에서 살아 있거나 기다리는 lit 대화를 나열합니다.
- `prune`(또는 프롬프트 `lit prune`)은 agy가 여기서 읽는 메모리·규칙 파일 가운데 무겁거나 저장소를 되풀이할 뿐인 것을 보고하고, 어느 파일도 바꾸지 않습니다.
- `workflow-check`는 이 agy가 워크플로와 `/goal`을 돌릴 수 있는지 알려 줍니다. `public-read <https-url>`은 공개 페이지 하나를 읽고, 로그인 벽이나 확인 페이지에서는 내용을 돌려주지 않고 멈춥니다.
- `path`는 설치된 플러그인 폴더를 보여 주고, `run -- <agy 인자>`는 LitGravity가 설치된 뒤 agy를 시작합니다. `invite @<github-id>`는 누가 초대했는지 이 컴퓨터에만 기록합니다.

<details>
<summary>각 부분이 쓰는 곳과 남기는 것</summary>

- 설치기는 자기 플러그인 폴더, 데이터 디렉터리(`$XDG_DATA_HOME/litgravity`), agy 전역 규칙 폴더의 전용 규칙 파일, 그리고 요청했을 때 agy 사용자 설정의 상태 표시줄 키와 글꼴 폴더의 아이콘 글꼴 파일 두 개(설치가 더하는 파일)만 씁니다. 설정 파일은 먼저 백업합니다. agy 자격 증명 파일은 읽지 않습니다. 설치기가 쓰지 않은 규칙 파일은 합치지 않고 첫 쓰기 전에 설치를 멈춥니다.
- 심볼릭 링크이거나, 남의 파일이거나, 설치 뒤 수정된 대상은 첫 쓰기 전에 설치를 멈춥니다. 수정한 사본을 남기고 싶으면 설치기가 알려 주는 명령으로 `~/.local/share/litgravity/saved/<범위>-<날짜>`에 옮깁니다. 이 폴더를 agy 플러그인 폴더 밖에 둔 데는 이유가 있습니다. agy는 플러그인 폴더에 있는 폴더를 모두 불러오므로, 플러그인 옆에 둔 사본은 두 번째 LitGravity로 돌아갑니다. `doctor`는 그런 사본이 남아 있으면 경고합니다. `--dry-run`은 아무것도 바꾸지 않습니다.
- `extensions`는 범위에 맞는 agy 스킬 폴더(`~/.gemini/config/skills/<id>` 또는 `.agents/skills/<id>`), `~/.gemini/extension-backups/`, 자기 원본 클론 `~/.cache/litgravity/extensions-src`에만 씁니다. 터미널이 없고 `--yes`도 없으면 계획만 출력하고, 터미널에서는 계획 뒤에 y/N을 묻습니다. 다른 곳에 둔 같은 이름의 스킬은 옮기지 않고, 영수증 없는 폴더는 제거하지 않으며, 지우는 일은 `prune-backups --yes`로 `~/.gemini/extension-backups/` 안에서만 합니다.
- 0.1.8까지의 릴리스는 엔진 캐시를 `~/.local/share/litgravity/runtime/`(`$XDG_DATA_HOME/litgravity/runtime/`)에 두었고, 150 MB가 넘기도 합니다. 이제 확장을 포함해 그곳을 읽거나 쓰는 것은 없고 `uninstall`도 남겨 두므로, 공간이 필요하면 그 폴더를 지우세요. 폴더가 남아 있는 동안은 `doctor`가 알려 줍니다.
- `lit team`은 팀 기록을 `.litgravity/team/<id>/`에 두고, 바꿀 때마다 잠깐 `.lock` 폴더를 잡습니다. 죽은 프로세스가 남긴 잠금은 저절로 풀립니다. 주인 기록이 없거나 주인 프로세스가 사라진 채 30초가 지나면, 또는 그 pid를 다른 프로그램이 물려받았더라도 10분이 넘으면 다시 가져옵니다. 그래도 팀 명령이 `team state lock timed out`으로 멈추면, 메시지에 잠금 폴더와 그 주인(pid와 잡은 시간, 또는 주인 기록 없음)이 나옵니다. 그 팀을 쓰는 대화를 닫은 뒤 메시지가 가리킨 폴더를 지우면 됩니다.
- agy를 시작하기 전에 `LITGRAVITY_HOOK_TRACE=<파일>`을 지정하면 훅 호출마다 한 줄씩 기록합니다. 지정하지 않으면 꺼져 있습니다.

</details>

## 설정과 작은 명령

`npx @litfamily/litgravity config`는 모든 설정을 지금 값, 고를 수 있는 값과 함께 보여 주며 아무것도 쓰지 않습니다.
`config <키>`는 하나를 보여 주고, `config <키> <값>`은 그 값을 바꾼 뒤 `KEY: value`를 출력합니다. 고를 수 없는 값이면
64로 끝나고 아무것도 바꾸지 않습니다. 값은 LitGravity 데이터 폴더의 `config.json`에 있습니다(`autoHandoff`는 폴더별이고, `autoHandoffDefault`는 설치가 모든 프로젝트용으로 저장하는 퍼센트입니다).

| 키 | 값 (첫 값이 기본) | 하는 일 |
|---|---|---|
| `agentFile` | on, off | agy 전역 규칙 폴더의 LitGravity 규칙. off는 바로 지웁니다 |
| `autonomy` | zero-touch, ask | start-work 실행 방식: 아무에게도 묻지 않음, 또는 단계를 미뤄 두고 `lit approve`를 기다림 |
| `mark` | on, meta, off | LitGravity나 확장 엔진이 만드는 파일: 보이는 표시와 메타데이터, 메타데이터만, 둘 다 없음(터미널 배너는 이것과 무관) |
| `look` | on, still, off | 상태 카드가 움직임, 멈춘 그림, 한 줄 상태 표시줄 |
| `motion` | full, subtle, off | 카드 노을 움직임: full, subtle(느리게), off(정지) |
| `accent` | flame, cyan, violet, green, gold | 상태 표시줄과 카드의 강조 색 |
| `appearance` | auto, dark, light | 카드의 터미널 배경 판단: auto(COLORFGBG), dark, light(한 줄) |
| `spinner` | on, off | agy가 일하는 동안 카드에 ACTIVE나 WORKING만 나올 자리, Tern에서는 `thinking`이 나올 자리에 `KINDLING` 같은 불꽃 낱말을 보여 줍니다. off면 원래 낱말이 나옵니다 |
| `club` | on, off | `invite` 뒤의 클럽 모양 |
| `style` | default, eli5, eli5-ko, concise | 세션 시작에 넣는 출력 스타일(영어 ELI5, 한국어 ELI5, 간결, 없음) |
| `autoUpdate` | on, off | 세션 시작에 더 새 레지스트리 버전을 기록합니다. 업데이트는 설치 명령으로 합니다. off는 그 단계를 건너뜁니다 |
| `notice` | host-no | agy는 플러그인의 알림을 보여 주지 않습니다. 카드가 YOUR TURN으로 대신 알립니다 |
| `attribution` | host-no(확인 전) | agy가 공동 작성자 줄을 붙이는지 아직 모릅니다. lit-commit은 붙이지 않습니다 |
| `receiptGate` | shadow, off, enforce | 통과한 검사 없이 코드를 고친 뒤: 기록만, 또는 턴 끝을 잡음(최대 두 번) |
| `verifyNudge` | off, on | 코드를 고친 뒤 검사가 없으면 턴 끝을 한 번 잡음 |
| `autoHandoff` | off, 1-99 | 이 폴더: 컨텍스트가 그 퍼센트 이상인 첫 턴 끝에서 한 번 멈추고 인계 문서를 씀. `autoHandoffDefault`보다 앞섭니다 |
| `autoHandoffDefault` | off, 1-99 | 모든 프로젝트: 같은 퍼센트, 설치가 묻는 값 |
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

- `lit check-back`은 저장된 상태(계획, 끝난 행, 다음 행, 보류한 단계, 열린 목표)에서 보고합니다. 그 턴에는 쓰기, 셸, 워크플로를 쓰지 말라고 모델에게 알리고, 하위 에이전트는 시작 전에 거절합니다. 다음 프롬프트가 이를 풀어 줍니다. agy는 플러그인에 타이머를 주지 않으므로 돌아왔을 때 직접 입력합니다.
- `lit workflow <작업>`과 `lit ultracode <작업>`은 기본 루프를 돌리면서 모델에게 `run_workflow` 팬아웃을 제안하고 `yes`를 기다리게 합니다. 기다리는 것은 모델에게 주는 지시이고, `run_workflow` 호출을 미리 보는 훅은 없습니다. "the CI workflow is broken, lit" 같은 문장은 평범한 수정 요청입니다.
- `lit lane-finalize <이름>`은 결과를 잃은 이 대화의 해당 이름 레인 중 가장 오래된 활성 레인을 닫습니다. 레인이 30분 동안 조용하다는 메모가 이 말을 알려 줍니다.
- `lit-handoff auto on <퍼센트>`, `lit-handoff auto off`, `lit-handoff auto status`(또는 `config autoHandoff <1-99|off>`): 컨텍스트가 그 퍼센트 이상인 첫 턴 끝에서 한 번 멈추고 모델이 인계 문서를 쓰게 합니다. agy는 플러그인이 대화를 압축하게 두지 않으므로, 새 대화로 가져가는 것은 이 인계 문서입니다. 카드는 기준보다 5포인트 낮은 곳부터 경고합니다. 폴더에 친 설정이 없으면 설치 때 저장한 퍼센트가 적용됩니다.
- `lit start order-page`처럼 폴더와 `.md`, 앞의 날짜를 빼고 이름만 적어도 그 이름의 열린 계획을 시작합니다.
- 계획 이름 없는 `lit start`는 열린 계획이 하나뿐이면 그 계획을 시작합니다. 여럿이면 최신 순으로 나열하고 아무것도 시작하지 않습니다.
- `lit ui <작업>`은 말에서 모드(build, polish, audit, harden)를 읽습니다. audit 턴에서는 파일을 바꾸지 말고 고치기 전에 물어보라고 모델에게 알립니다. 쓰기를 미리 막는 훅은 없습니다.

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
- 승인된 실행의 파일을 한 대화가 최근 2시간 안에 썼다면, 다른 대화는 그 실행을 취소하거나 새 실행을 시작할 수 없습니다. 둘 다 한 문장과 함께 거절됩니다. 다만 그 대화의 파일 쓰기와 셸 명령은 막지 않습니다. agy에는 미리 안전하게 확인할 방법이 없기 때문이니, 실행 하나에는 쓰는 대화를 하나만 두세요. 2시간 동안 조용하면 같은 계획의 시작이 실행을 넘겨받습니다. agy에는 세션 종료 이벤트가 없어서 "끝났다"는 침묵으로 읽습니다.

모든 가드 거절은 "Not a crash: LitGravity stopped this call on purpose"로 시작하므로, agy 자체의 오류 표시를 고장으로 오해하지 않습니다. `plugin/references/reader-contract.md`는 하위 에이전트 보고를 사용자에게 닿기 전에 어떻게 거르는지 설명합니다(agy에 하위 결과를 가로챌 훅이 없으므로 권고 형태입니다).

## lit을 입력하는 모든 방법

**간단하게.** 평소처럼 요청을 쓰고 맨 앞에 `lit`을 붙입니다. `로그인 버튼 고쳐줘 lit`처럼 맨 끝에 붙여도 똑같이 알아듣습니다.

```text
lit src/dates.js의 날짜 파싱 버그 고쳐줘
```

agy가 목표를 정하고, 실패하는 테스트를 쓰고, 버그를 고치고, 결과를 확인한 뒤 확인한 내용을 알려 줍니다. 프로젝트에 테스트 명령이 있고 요청이 무언가를 바꾸는 일이면 첫 답장에 요청 문장으로 만든 목표 질문이 하나 붙고, `yes`라고 답하면 agy에 붙여 넣을 `/goal` 한 줄을 줍니다. 읽기만 하는 요청(설명, 검토, 조사, 계획)에는 목표 질문이 붙지 않습니다. 대부분의 작업은 이것으로 충분합니다.

LitGravity는 `lit`이라는 말 없이는 아무것도 시작하지 않으므로, `lit` 없는 프롬프트는 평범한 agy 프롬프트입니다. 계획을 승인해 시작하면 실행은 파일의 복원 지점을 저장한 뒤 당신에게 아무것도 묻지 않고 끝까지 갑니다. 묻는 쪽을 원하면 `npx @litfamily/litgravity config autonomy ask`로 바꿉니다([실행 방식](#자리를-비운-사이-끝나는-start-work)).

**본격적으로.** 큰 작업은 한 단계씩 나아갑니다. 각 단계가 남긴 파일을 다음 단계가 읽고, 필요 없는 단계는 건너뛰면 됩니다.

| 단계 | 입력 | 하는 일 |
| --- | --- | --- |
| 1. 넓게 보기 | `lit brainstorm <질문>` | 선택지를 많이 낸 뒤 점수를 매겨 몇 개로 추립니다 |
| 2. 구체화 | `lit interview <아이디어>` | 목표가 분명해질 때까지 agy가 묻고, 정리한 명세를 저장합니다 |
| 3. 계획 | `lit crucible <접근법>` 또는 `lit plan <작업>` | crucible은 접근법의 약점부터 찔러 보고 살아남은 조건을 계획으로 넘깁니다. `lit plan`은 `plans/<slug>.md`를 쓰고 승인을 묻습니다 |
| 4. 실행 | 계획 질문에 `yes`, `lit start plans/<slug>.md`, 또는 `lit loop <작업>` | 테스트와 확인을 거치며 한 단계씩 만들어 갑니다 |
| 5. 검토 | `lit review` | 다섯 갈래로 검토하고 발견한 문제부터 알려 줍니다 |
| 6. 넘겨주기 | `lit handoff` | 한 일, 확인한 것, 다음 할 일을 `.litgravity/handoff/latest.md`에 남깁니다 |

```text
입력      lit plan a tiny todo app
동작      plan 스킬을 읽고 저장소를 살핀 뒤, 작업 순서와 확인 기준을 plans/todo-app.md에 씀
마무리    Approve plan and start work? (yes / yes goal / no)
```

| 입력 | 일어나는 일 |
|---|---|
| `lit` | 기본 루프가 돌거나, `lit start`로 시작해 둔 계획을 이어받습니다 |
| 경로가 이미 켜진 상태에서 다시 `lit` | 짧은 "이어 갑니다" 메모만 갑니다 |
| `lit plan`, `lit review`, `lit research`, `lit debug`, `lit handoff`, `lit now`, `lit brainstorm`, `lit team`, `lit humanize` | 그 경로를 고릅니다 |
| `lit now`, `lit 지금`, `lit 현황` | 이 대화의 상황과 지금 내가 할 일을 알려 줍니다. 새 대화에서는 최근 대화들을 모은 카드를 보여 줍니다([자세히](#지금-상황-보기)) |
| `lit +x +y <task>` | 이름을 댄 스킬을 돌리고, 첫 번째가 주 스킬입니다 |
| `lit <다른 경로>` | 경로를 바꿉니다 |
| 그 자리에 쓴 스킬 id(`lit debugging`, `lit structural-search`) | 그 스킬을 실행합니다. `/litgravity:<스킬-id>`는 같은 일을 슬래시 명령으로 합니다 |
| `lit new` | 처음부터 다시 시작합니다 |
| `lit check-back` | 저장된 상태(계획, 끝난 행, 다음 행, 보류한 단계, 열린 목표)에서 보고만 하고, 그 턴에는 다른 일을 하지 않습니다 |
| `lit workflow <작업>`, `lit ultracode <작업>` | 기본 루프를 돌리고 `run_workflow` 팬아웃을 제안하며, 나중에 당신이 `yes`라고 해야 시작합니다 |
| `lit prune`, `lit invite @<id>` | 같은 이름의 명령을 프롬프트에서 실행합니다. 메모리·규칙 파일을 읽기만 하는 보고서와 초대 기록입니다 |
| `lit lane-finalize <이름>` | 실행이 기다리는데 결과를 잃은 이 대화의 도우미 레인 하나를 닫습니다 |
| `<작업> lit`, `<작업> lit-loop`, `<작업> litwork`, `<작업> lit-hijack` | 같은 단어를 앞에 쓴 것과 똑같이 돕니다. 그 앞의 말이 작업이 되고, 목표 질문도 그 말로 만듭니다. `what does lit-loop do?` 같은 질문은 평범한 프롬프트로 남습니다 |

`npx @litfamily/litgravity list`는 모든 스킬과 그 스킬에 닿는 단어를 출력합니다.

## 들어 있는 것

모든 lit 턴은 아래 부품으로 같은 순서를 따릅니다. 큰 변경은 첫 편집 전에 계획으로 적고, 작업은 한 대화보다 오래 남는 목표 기록 아래에서 행마다 테스트와 함께 만들며, 합치기 전에는 두 번째 눈이 검토합니다. 조사는 출처를 밝히고, 문서와 글은 깔끔하게 읽히며, 턴은 다음 대화가 읽을 인계 메모로 끝납니다.

| 부분 | 내용 | 역할 |
|---|---|---|
| 스킬 43개 | 참고 문서와 스크립트를 담은 agy 스킬 33개와 확장의 스텁 10개 | 계획, 구현, 확인, 조사, 작성, 인계 |
| 에이전트 11개 | agy가 타입 이름으로 시작하는 하위 에이전트 | 계획, 실행, 검증, 검토, 한국어 글 |
| 훅 6개 | 세션 시작, 매 턴, 매 도구 호출, 종료 게이트에서 실행 | `lit` 라우팅, 미완 턴 붙잡기, 도구 ledger 기록 |

agy는 `SKILL.md`의 앞 24,000바이트만 불러오므로, 필요할 때 읽는 스킬 33개는 참고 문서, 스크립트, 템플릿을 자기 폴더에 두고 긴 내용은 `references/`에 넣어 스킬이 열 파일을 알려 줍니다. 스킬 묶음은 루프와 목표, 아이디어와 계획, 구현, 검토와 정리, 조사와 지식, 팀, 글, 이어가기와 안내, 도구이고, 옮겨 간 묶음의 스텁 10개가 더해집니다([확장](#확장) 참고).

- **둘러보기.** agy에서 `/skills`를 치면 LitGravity 스킬이, `/hooks`를 치면 플러그인의 훅이 나옵니다.
- **호스트 프로그램.** 스킬은 이미 설치된 Python 3, 브라우저 작업용 Chrome 또는 Chromium, ast-grep, ripgrep, `lsp`가 돌리는 언어별 검사기를 부릅니다. 빠진 것과 설치 명령은 `doctor`가 알려 주며, LitGravity는 소프트웨어를 전역으로 설치하지 않습니다.
- **에이전트.** agy가 `invoke_subagent`로 타입 이름을 지정해 시작합니다. lit-planner, lit-executor, lit-verifier, qa-runner, quality-reviewer, librarian-researcher, 그리고 한국어 글 에이전트 5개(korean-style-analyzer, korean-prose-editor, meaning-preservation-auditor, native-flow-reviewer, polish-orchestrator)입니다. 검토용 에이전트와 한국어 에이전트는 읽기와 검색 도구만 받습니다.
- **모델.** `npx @litfamily/litgravity models`는 agy가 제공하는 모델과 추론 강도를 agy에서 직접 읽어 보여 줍니다. Google이 나중에 모델을 추가하면 LitGravity를 업데이트하지 않아도 목록에 나타납니다.

<details>
<summary>훅 이벤트 6개</summary>

- SessionStart는 새 대화가 시작될 때 한 번, LitGravity 경로 목록과 가장 최근 인계 메모(6,000자까지), 고른 출력 스타일, 아직 열린 행이 있는 가장 최근 계획, 업데이트 알림을 알려 줍니다. 업데이트 알림과 `lit now` 안내는 프로젝트마다 한 번만 나옵니다(`.litgravity/shown/notices.jsonl`).
- Stop 훅은 lit 경로가 한 번이라도 지나간 대화의 턴이 끝날 때마다 `.litgravity/handoff/auto.md`를 저장합니다. 마지막 요청, 다음 계획 행, 열려 있는 목표 기준, 마지막 답의 끝부분이 담깁니다. agy에 없는 압축 이벤트를 대신하는 장치이고, 플러그인이 압축을 시작할 수는 없으므로 저장해도 대화가 짧아지지는 않습니다. 첫 저장 뒤 첫 턴에 LitGravity가 모델에게 한 줄을 사용자에게 알리라고 요청합니다(대화마다 한 번): `Handoff saved (.litgravity/handoff/auto.md). agy lets no plugin compact a conversation, so this one's context is unchanged; start a new conversation in this folder when it gets long and it opens with that note.` start-work 실행이나 목표가 열려 있으면 한 문장이 더 붙습니다: `LitGravity keeps the open run going in this conversation; agy lets no plugin type a prompt, so a new conversation picks it up only after you ask.` 말하는 쪽은 모델이므로 보장은 아니고 권고입니다. 실행을 이어 가게 하는 start-work와 목표의 Stop 보류는 끝에 `If earlier steps are out of view, read .litgravity/handoff/auto.md first.`를 붙입니다. agy가 맥락을 언제 줄였는지 훅이 알 수 없기 때문입니다. `litgravity doctor`의 `auto handoff` 행도 같은 한계를 적습니다. `LITGRAVITY_AUTO_HANDOFF=0`이면 저장, 전체 메모 전달, 이 한 줄이 모두 꺼지고, SessionStart는 예전처럼 `latest.md`만 가리킵니다.
- PreInvocation은 `lit` 라우터입니다. agy에는 프롬프트 훅이 없으므로, 한 턴의 첫 모델 호출에서 라우터가 대화 기록의 가장 최근 프롬프트를 읽고, 다시 진입 규칙을 적용한 뒤, 읽을 스킬 파일을 알리는 단계 하나를 끼워 넣습니다.
- PostInvocation과 Stop은 agy가 미리 실행할 수 없는 검사를 맡습니다([한계](#지금-agy가-막아-두는-것-자세히) 참고). Stop은 끝나지 않은 턴도 붙잡으며, 자세한 내용은 [붙잡힌 턴](#붙잡힌-턴과-ledger)에 있습니다.
- PreToolUse는 하위 에이전트를 시작하거나 정의하는 호출에만 걸려 있습니다. lit-plan이 켜져 있는 동안에는 쓰기가 가능한 하위 에이전트를, `lit check-back` 턴에서는 모든 하위 에이전트를 거절합니다. 파일 쓰기, 셸 명령, `run_workflow`는 이 훅에 닿지 않으므로, 그쪽의 제한은 모델에게 주는 지시와 나중에 하는 확인으로 이루어집니다.
- PostToolUse는 경로가 켜져 있는 동안 도구 호출마다 `.litgravity/ledger/<대화>.jsonl`에 한 줄을 남깁니다. 키 모양의 값은 가립니다. ledger가 조용하면 훅이 불러와지지 않은 것입니다.

</details>

## 알아서 쓰는 스킬과 하위 에이전트

프롬프트를 `lit`으로 시작하면 LitGravity가 맞는 스킬을 고르고, 주요 스킬의 핵심 단계를 같은 메모에 담아 agy에게 줍니다. 그래서 모델은 파일을 열지 않고도 그 단계를 압니다. 핵심 단계를 담는 스킬은 일곱 개로, debugging, refactor, review-work, litresearch, structural-search, lit-humanizer, lit-crucible입니다. agy는 파일을 처음 고치기 전에 `Skills: debugging use`처럼 무엇을 쓰는지 한 줄로 밝히고 그 단계를 따릅니다. 핵심 단계가 없는 스킬은 그 일이 시작될 때 전체를 읽거나, 이유 한 줄과 함께 건너뜁니다.

일이 크거나 위험하면 하위 에이전트도 부릅니다. 이 판단은 `lit` 작업 프롬프트(`lit-loop`, debugging, refactor, structural search)의 말만 보고 다섯 칸짜리 사다리에서 내리고, 메모에 `Route:` 한 줄을 더합니다. 하위 에이전트를 직접 시작하는 훅은 없으므로, 이 줄은 모델이 따르는 안내입니다.

- **single.** 질문, 작은 수정, 서로 얽힌 편집은 한 번에 끝냅니다. 아래 칸에 맞지 않는 것도 같습니다.
- **explore.** 저장소 전체를 가로질러 읽는 일은 읽기만 하는 `librarian-researcher`가 먼저 봅니다.
- **parallel.** 이름을 댄 여러 패키지에 걸친 일은 패키지마다 하위 에이전트를 하나씩 두고, 파일을 쓰는 쪽은 자기 브랜치에서 일합니다.
- **fan-out.** 비슷한 항목이 수십 개면 먼저 에이전트 수와 비용을 알려 주고 한 번 묻습니다.
- **review.** 마이그레이션, 로그인·토큰 코드, 릴리스, 배포 같은 위험한 변경은 끝내기 전에 새 `quality-reviewer`가 봅니다.

`npx @litfamily/litgravity why "<프롬프트>"`는 그 프롬프트가 어떤 경로를 타고 어떤 규칙이 골랐는지 보여 주며, 아무것도 쓰지 않습니다. `lit` 없는 프롬프트에는 이 중 아무것도 붙지 않습니다.

## 상태 표시줄

프롬프트 아래 상태 표시줄이 지금 작업이 어디쯤인지 보여 줍니다. 모델과 강도, 컨텍스트와 쿼터 게이지(컨텍스트 게이지는 1퍼센트마다 움직입니다), 시계가 달린 지금 경로, 현재 단계가 켜진 경로 지도입니다. 폭이 60칸 이상이고 높이가 20줄 이상인, 256색이나 트루컬러의 어두운 터미널(256색만 알리는 터미널도 이제 카드를 받고, macOS Terminal.app은 `LITGRAVITY_HUD_COLOR=256`이나 어두운 `COLORFGBG`가 필요합니다)에서는 테두리 카드가 됩니다. 알약과 게이지가 둥글고, 다음 할 일과 마지막 도구, 레인과 스킬이 함께 나오며, 반쯤 잠긴 해와 반짝이는 바다가 놓입니다. 아래 그림은 실제 렌더러의 출력을 그린 것으로, `lit`을 치기 전, 루프가 일하는 중, 답을 기다릴 때입니다.

<p align="center"><img src="./assets/litgravity/status-states.webp" width="960" alt="테두리 카드로 그린 상태 표시줄의 세 가지 모습. 모두 오른쪽에 반쯤 잠긴 줄무늬 해와 바다가 있습니다. lit 전에는 READY와 아직 lit 경로가 없다는 말이 보이고, 아래쪽 테두리에 모델, 42퍼센트 컨텍스트 게이지, 쿼터, 브랜치가 있습니다. lit-loop가 일하는 중에는 GREEN이 둥근 알약으로 켜진 PIN부터 RECORD까지의 지도, 마지막 도구와 지난 시간, 게이지가 달린 기준 1/2과 다음 할 일, 스킬 칩이 더해집니다. 답을 기다릴 때는 테두리와 알약, 해가 호박색이 되고 YOUR TURN이 보입니다." /></p>

해는 글자가 쓰지 않는 칸에만 그려지고, 글자가 자리를 쓰면 작아집니다. 노을은 agy가 줄을 다시 그리는 동안 시계를 따라 움직이고, 다시 그리지 않으면 쉽니다. 다시 그리는 빈도는 agy가 정하고, 해가 선 자리는 그대로입니다. `NO_COLOR`, 16색, ASCII 모양, 좁거나 낮은 창, 밝은 배경이라고 알리는 터미널에서는 한 줄 그대로이고, 어느 경우인지는 `litgravity doctor`가 알려 줍니다. 설치할 때 `--status-line`을 주면 켜집니다. 칸 구성, 색, 둥근 모양과 네모난 모양, 평문 모양, `lit now`·YOUR TURN·검토 레인·DONE 모양은 [칸 하나하나](#칸-하나하나)에 있습니다.

카드는 지금 사실인 것만 보여 주고, 뒷받침할 사실이 없는 부분은 비워 둡니다. agy가 수치를 보내면 쿼터 가장자리에 5시간 한도와 주간 한도가 나란히 나오고, 지금 속도로는 초기화 전에 바닥날 때만 `out ~2h` 같은 대략적인 경고가 붙습니다. 아래쪽 가장자리에는 지난 턴의 무게와 캐시 비율(`turn +1.7k · cache 91%`)이 더해집니다. 10분 동안 말이 없는 도우미는 호박색으로 바뀌며 `quiet for 12m`이라고 적힙니다. agy가 불러온 것보다 새 LitGravity가 설치되어 있으면 `restart to <version>` 칩이 뜨고, 자동 인계 기준을 정해 두었으면 `handoff@65%`가 보입니다. 단계가 기다리는 동안 카드는 `2 parked`, `paused · approval needed`, `paused · waiting on you` 중 하나를 말합니다. `look`, `motion`, `accent`, `appearance`, `glyphs` 설정이 그리는 방식을 바꾸고, `litgravity config`가 모두 보여 줍니다.

### 실행 지켜보기

상태 카드는 선택해서 켜는 상태 표시줄입니다(`install --status-line`). 경로 이름을 보여 주고, 루프의 단계를 PIN에서 RECORD까지 그리며, 목표의 기준을 세고 다음 기준을 알려 줍니다. 쓰고 있는 도구를 보여 주고, 아래쪽 가장자리에 컨텍스트와 쿼터를 둡니다. 빈 칸의 노을은 시계를 따라 움직이므로 agy가 다시 그릴 때마다 움직이고, 다시 그리지 않으면 멈춰 있습니다.

<table>
<tr><td valign="top"><img src="./assets/litgravity/showcase/card-work.webp" width="860" alt="몇 초 간격으로 세 번 다시 그린 상태 카드를 위아래로 쌓은 그림. lit-loop이 GREEN이고 PIN과 RED에 체크가 있으며, 기준 1/2와 다음 기준이 적혀 있고, run_command가 쓰이는 중이며, 스킬 lit-loop와 review-work, 컨텍스트 42%, 쿼터 28%, 브랜치 main이 보입니다. 바다의 반짝임과 별은 다시 그릴 때마다 다르고 해는 그대로입니다." /><br /><b>상태 카드</b> · 한 가지 상태, 시계가 다른 세 순간</td></tr>
<tr><td valign="top"><img src="./assets/litgravity/showcase/card-lanes.webp" width="860" alt="도우미 레인 세 개 lit-executor, qa-runner, lit-verifier가 모두 실행 중이고 그중 둘은 단계 수가 적혀 있는 상태 카드. 위쪽은 GREEN 단계의 lit-loop입니다." /><br /><b>상태 카드</b> · 도우미 레인 세 개</td></tr>
<tr><td valign="top"><img src="./assets/litgravity/showcase/card-states.webp" width="860" alt="상태 카드 두 장을 위아래로 쌓은 그림. 위쪽은 호박색이고 모서리에 YOUR TURN이 있으며 기다리는 질문과 기준 1/2가 보입니다. 아래쪽은 PIN, RED, GREEN, VERIFY, REVIEW, RECORD가 모두 체크되어 있고 모서리에 DONE이 있습니다." /><br /><b>YOUR TURN과 DONE</b> · 당신에게 물었을 때, 그리고 모든 단계에 체크가 들어갔을 때</td></tr>
</table>

### 칸 하나하나

상태 표시줄은 프롬프트 아래 한 줄이고(256색이나 트루컬러 터미널에서는 카드, 아래 참고), LitFamily 상태 표시줄 모양을 따릅니다. `[🔥LIT v…]` 표시(트루컬러에서는 ` 🔥LIT v… ` 알약) 뒤의 모든 칸은 LitGravity의 불꽃 주황 한 가지 색입니다. 순서는 `model [effort] │ ctx █▎░ 42%/1049k │ quota ▌░ 28% ↻ 2h5m`이고, 그 뒤에 지금 도는 lit 경로를 이름과 시계로(처음 90초는 앞에 분홍 `IGNITED`가 붙습니다. 맨 앞의 표시가 LIT 배지 하나이고, 경로가 도는 동안에도 버전을 유지합니다), 그 경로가 지도에서 어디쯤인지를 보여 줍니다. litwork와 lit-loop는 열린 기준의 증거 파일을 읽어 PIN, RED, GREEN, VERIFY, REVIEW, RECORD 중 하나를, 계획과 start-work는 interview, plan, work, review, done 중 하나를 계획 행 수와 함께 보여 줍니다. lit-team은 레인을 보여 주고, agy가 함께 넘겨주는 비용, 백그라운드 작업, 브랜치, 제목이 이어집니다. 컨텍스트와 쿼터 게이지는 70%에서 노랑, 90%에서 빨강이 됩니다. `lit-handoff auto on <N>`을 켜 두면 컨텍스트 게이지는 정해 둔 인계 시점을 따라 N-10부터 노랑, N부터 빨강이 됩니다. 터미널이 좁으면 덧붙인 정보부터 빠지고 경로와 컨텍스트 게이지는 남습니다. `NO_COLOR`는 색을 끄고, `LITGRAVITY_HUD_ASCII=1`은 모든 기호를 ASCII로 바꿉니다. agy에 이미 다른 상태 표시줄이 있으면 설치기는 손대지 않습니다. `install --status-line --replace-status-line`을 쓰면 원래 값을 저장한 뒤 바꾸고, `uninstall`이 그 값을 되돌려 놓습니다.

256색이나 트루컬러의 어두운 터미널에서는 같은 내용을 더 넉넉하게 담은 테두리 카드가 됩니다(256색에서는 가장 가까운 색으로 똑같은 카드를 그립니다. 256색만 알리는 터미널, 예를 들어 기본 tmux는 이제 한 줄 대신 카드를 받습니다. macOS Terminal.app은 256색과 배경 정보 없음만 알리고 기본 프로필이 밝아서, `COLORFGBG`가 어두운 배경이라고 알리거나 `LITGRAVITY_HUD_COLOR=256`으로 요청하지 않으면 한 줄로 남습니다). 위쪽 테두리에는 마크, 시계가 달린 경로, 상태 낱말 하나(READY, 현재 단계, YOUR TURN, DONE, REVIEW, REWIND, ERROR)가 있습니다. agy가 일하는데 이름 붙일 단계가 없으면 그 자리에 `KINDLING` 같은 불꽃 낱말이 나옵니다. 낱말은 agy가 줄을 다시 그릴 때 10초쯤마다 바뀌고, 멈춰 둔 카드에서는 하나로 남습니다. 제목이 쓸 자리가 모자라거나 `config spinner off`이면 ACTIVE나 WORKING이 나옵니다. 안쪽에는 줄이지 않은 단계 지도와 오른쪽 끝의 마지막 도구와 지난 시간, 목표나 계획의 게이지와 `next ▸`, 열을 맞춘 스레드와 레인, 경로의 스킬이 차례로 놓입니다. 계획에 `BLOCKED`나 `IMPOSSIBLE`로 표시된 채 남은 행이 있으면 계획의 숫자 옆에 그 개수가 `3/22 · 18 blocked`처럼 나옵니다. Tern의 카드와 목록에도 나오고, 자리가 좁으면 이 개수부터 빠집니다. 아래쪽 테두리에는 모델, 컨텍스트와 쿼터 게이지와 초기화까지 남은 시간, 브랜치, 비용이 있습니다. 버전은 카드가 충분히 넓을 때 위쪽 테두리의 마크 안에 나오고, 한 줄 모양에서는 맨 앞 표시에 나옵니다. 플러그인의 매니페스트를 읽지 못하면 둘 다 버전을 뺍니다. 테두리는 분홍에서 보라를 지나 LitGravity의 주황으로 물들고, 답을 기다릴 때는 호박색, 오류에서는 빨강이 됩니다. 모든 칸은 파일이나 agy가 넘겨준 값에서 읽고, 근거가 없는 칸은 비웁니다. 글자가 쓰지 않는 칸에는 반쯤 잠긴 해와 반짝이는 바다가 있습니다. 자리가 있으면 해는 세 줄이고, 없으면 한두 줄입니다. 해가 설 자리를 내려고 일하는 중과 기다리는 중 카드에서는 `next ▸` 뒤의 말을 앞부분만 남길 수 있습니다. YOUR TURN에서는 노을이 호박색이 되고, `lit adhd`에서는 무지개와 함께 색이 돕니다.

카드는 폭이 60칸 이상이고, 터미널이 높이를 알려 줄 때는 20줄 이상이어야 나옵니다. 24줄부터는 한 줄이 더 생겨 해가 온전히 보입니다. 레인이 있으면 카드가 더 커집니다. 창이 낮으면 레인보다 스킬을 먼저 숨기고, 실패했거나 막힌 레인은 숨기지 않습니다. 그 밖에는 간결한 한 줄입니다. 좁거나 낮은 창(노을 색은 그대로), `NO_COLOR`, 16색(`LITGRAVITY_HUD_COLOR=16`으로 고를 수 있고, `=256`은 256색 카드를 고릅니다), `LITGRAVITY_HUD_ASCII=1`, `COLORFGBG`가 밝은 배경이라고 알리는 터미널이 그렇습니다. 한 줄이 된 이유는 `litgravity doctor`가 알려 줍니다. doctor에 `status line form` 행(이 터미널에서 카드인지 한 줄인지와 이유, 예: `card needs 60x20, terminal is 50x15`), `status line` 행(설정 전에는 `install --scope user --status-line`이 설정을 쓸 때까지 agy가 스크립트를 실행하지 않음), `status line draws` 행(예시 payload를 그릴 수 있는지와 스크립트가 기록한 그리기 실패. 그 뒤 agy에는 브랜드만 보였고, 스크립트는 그 줄을 출력한 뒤 0으로 끝나 agy가 상태 표시줄을 끄지 않습니다)이 있습니다. 노을은 시계를 따라 200 ms 단위로 움직입니다. 바다 위로 반짝임이 흐르고, 별이 가끔 깜빡이고, 해의 틈이 내려갔다 올라옵니다. 해가 선 자리는 그대로입니다. agy가 줄을 다시 그리는 동안 움직이고, 다시 그리지 않으면 쉽니다. 다시 그리는 빈도는 agy가 정합니다. 매번 그 순간의 장면을 그리므로 빈도가 달라도 움직이는 속도는 같습니다.

알약과 게이지의 끝은 상태 표시줄, 카드, 설치기 어디서나 똑같이 둥글거나 똑같이 평평하며, 고를 것은 없습니다. Windows Terminal, VS Code, WezTerm, Ghostty, kitty에서는 둥글고, SSH로 접속한 창에서는 끝 모양이 없으며, 그 밖에는 Nerd Font가 깔려 있는지로 정합니다. 글꼴은 파일 이름만 하루에 한 번 봅니다. 글꼴이 없으면 끝 모양을 그리지 않고, 게이지도 대괄호 없이 칸만 그립니다(`ctx █▎░ 42%`). 예전 `install --glyphs`가 저장한 선택은 `auto`로 읽고, `--glyphs auto`는 받아들이되 아무 일도 하지 않습니다.

`install`과 `update`는 macOS와 Linux에서 아이콘 글꼴이 하나도 없을 때 묻지 않고 글꼴 하나를 더합니다. 기호만 담은 Nerd Font v3.5.1(`SymbolsNerdFontMono-Regular.ttf`와 라이선스 파일)을 `~/Library/Fonts`에, Linux에서는 `${XDG_DATA_HOME:-~/.local/share}/fonts`에 넣습니다. 압축 파일과 두 파일의 SHA-256을 확인하고, 있던 파일은 덮어쓰지 않으며, 무엇이든 실패하면 이유를 한 줄로 알리고 글꼴 없이 설치를 마칩니다(종료 코드 0). Windows는 그대로입니다. Windows Terminal과 VS Code가 끝 모양을 직접 그리기 때문입니다. 자동 업데이트는 내려받지 않습니다. 대신 아이콘 글꼴이 없는 컴퓨터에서 세션이 시작되면 같은 설치를 분리된 자식 프로세스로 하루에 한 번까지, 60초 안에 끝나게 시작하고 기다리지 않습니다(하루 한 번의 기록은 상태 폴더의 `font-install.json`). `LITGRAVITY_ICON_FONT_SOURCE=<zip>`을 주면 그 압축 파일의 로컬 사본을 읽습니다. `uninstall`은 자기가 더한 파일이 그대로일 때만 지웁니다. 설치의 마지막 줄과 doctor 판정 바로 윗줄이 지금 상태를 알려 줍니다. `ROUND_ENDS: ready`는 이 터미널이 둥근 끝을 직접 그린다는 뜻, `check`는 아이콘 글꼴이 있지만 터미널이 그 글꼴을 쓰는지는 눈으로 봐야 안다는 뜻이고, `square`에는 이유와 고치는 방법 하나가 붙습니다.

상자가 보일 때: 터미널 글꼴을 온전한 Nerd Font로 바꾸거나, 기호 글꼴을 대체 글꼴로 더하세요(iTerm2 Non-ASCII Font, VS Code `terminal.integrated.fontFamily`, kitty `symbol_map`). Terminal.app에는 대체 글꼴 설정이 없어 온전한 Nerd Font가 필요합니다. 그동안 끝 모양을 끄려면 `LITGRAVITY_HUD_GLYPHS=square`를 설정하세요. 이것이 유일한 탈출구이며 어디서나 평평한 형태로 그립니다.

색이 꺼진 곳에서는 같은 줄이 다음처럼 평문으로 나옵니다.

```text
[LIT] | GF3.8 | ctx #-- 42%/1049k | [LIT] . lit-loop 2:20 | [PIN] = RED . - GREEN . - VERIFY . - REVIEW . - RECORD .
```

몇몇 순간에는 줄의 모양이 바뀝니다. `lit now` 카드가 나올 때(모델이 수집기를 돌리거나 그 스킬을 읽었고, 도는 작업 경로가 없을 때)는 칸마다 색이 다른 느린 무지개가 됩니다. 턴이 질문, 승인 요청, BLOCKED 보고로 끝나거나 목표가 결정을 기다리면, 줄이 호박색이 되고 다시 입력할 때까지 `⚠ YOUR TURN · <이유>`를 띄웁니다. `lit review work`가 도는 동안에는 다섯 레인(goal, qa, quality, security, context)이 보고하는 대로 레인마다 제 색과 판정 표시를 달고 나타나며, `2/5` 같은 수도 함께 보입니다. 경로가 도는 사이 계획이나 목표가 끝나면 `✦ DONE ✦`이 20초 동안 뜹니다. 같은 워크스페이스의 다른 대화는 `+2 running · 1 idle` 같은 수 하나로 보이고(줄이 좁으면 `+3 others`로 줄어듭니다), 각 대화의 훅이 남기는 작은 liveness 기록에서 읽습니다. 방금 끝난 start-work는 1분 동안 끝난 것으로 셉니다. agy는 줄을 다시 그리는 때를 스스로 정하므로 어떤 모양도 다시 그려지기를 기다려야 뜻이 통하는 일은 없습니다. 글자는 그대로 있고 노을만 다시 그릴 때 움직이며, `NO_COLOR`에서도 표시 글자는 평문으로 남습니다.

### Tern의 LIT 카드

Tern 앱에서 `agy`를 실행하면 Tern이 자기 채팅창을 띄우므로 agy의 상태 표시줄도 LIT 카드도 보이지 않습니다. `litgravity tern install`은 둘 다 채팅 안에 넣습니다.

- 카드는 입력칸 위에 있습니다. `🔥 LIT` 표시와 계획이나 경로 이름, 상태(READY, PLAN, WORK, REVIEW, DONE), 지금 단계가 켜진 단계 길, 할 일 개수와 다음 할 일, 마지막 도구, 도우미 셋까지, 스킬이 보이고, 아래쪽 가장자리에는 컨텍스트, 5시간 한도와 주간 한도(agy가 보여 줄 때), 브랜치, 모델, 이 폴더의 다른 대화, 버전이 나옵니다. 카드와 상태 표시줄은 agy의 원래 화면에서와 같은 모습이고, Tern에서 정한 글꼴과 글자 크기를 따릅니다. agy가 일하는 동안에는 터미널에서처럼 움직입니다. 지금 단계의 배지가 숨 쉬고, 그 배지와 쓰는 스킬 위로 빛이 지나가고, 테두리를 따라 혜성이 돌고, 별이 깜빡이고 바다가 일렁입니다. 쉴 때, 채팅에서 30분 동안 새 소식이 없을 때, `config motion off`나 `config look still`일 때, 시스템이나 Tern이 움직임을 줄일 때는 멈추고, `config motion subtle`이면 느려집니다. 당신을 기다리는 일이 있으면 주황색이 되고 YOUR TURN과 그 내용을 보여 줍니다.
- 카드의 마지막 줄은 지금 누구 차례인지 알려 줍니다. agy가 일하는 동안에는 `usually 4–8 min`(보통 4~8분), 계획을 실행할 때는 `about 13–19 min left`(13~19분쯤 남음)처럼 나옵니다. 이 컴퓨터에서 최근 스무 번 걸린 시간으로 셈하고, 다섯 번이 쌓이기 전에는 아무 말도 하지 않습니다. 차례가 끝나면 뒤에서 아직 도는 명령을 `still runs: Run the release gate`처럼 알려 주거나, `helpers still work`(도우미가 아직 일함), `nothing runs · nothing for you`(도는 것도, 내가 할 일도 없음)라고 나옵니다. agy는 턴이 끝날 때 아직 도는 것이 있는지는 알려 주지만 무엇인지는 늘 알려 주지는 않습니다. 그럴 때는 `something still runs`라고 나옵니다. 오래된 agy는 이것도 알려 주지 않아서 아무 말도 나오지 않습니다.
- Tern의 옆쪽 탭 아래에는 이 창의 agy 채팅이 어느 탭에 있든 모두 목록으로 나옵니다. `?`는 나를 기다리는 채팅, 점은 일하는 채팅, `✓`는 내가 다른 곳을 보는 동안 끝난 채팅, `!`는 실패한 채팅입니다. 채팅마다 도우미가 여섯까지 그 밑에 나오고, 맡은 일과 마지막 도구, 걸린 시간이 보입니다. 기다리는 채팅에는 묻는 말이 나옵니다. 답의 마지막 질문을 80자까지 보여 주고, 찾지 못하면 `it asks you something`(뭔가 묻고 있음)이라고 나옵니다. `lit approve`를 기다리는 단계가 있으면 그것을 보여 줍니다. 이름 옆에는 얼마나 기다렸는지, 언제 끝났거나 실패했는지가 나오고, 컨텍스트가 80% 넘게 차면 주황색 퍼센트가 붙습니다. 채팅을 누르면 그리로 가고, 맨 윗줄을 누르면 목록이 접힙니다. Tern 명령 팔레트의 `Next agy chat that needs me`(나를 기다리는 다음 agy 채팅)는 기다리거나 실패했거나 끝난 채팅으로 하나씩 데려갑니다. 표시는 Tern이 플러그인을 다시 읽어도 남고, 그 채팅을 보거나 채팅이 다시 일하면 사라집니다. 맨 윗줄에는 `1 for you`(내 차례 1개), `3 at work`(3개가 일하는 중), `nothing runs`가 나옵니다. `nothing runs`는 이 창의 모든 채팅에서 agy가 도는 것이 없다고 알려 왔다는 뜻입니다. 탭을 위쪽에 두면 Tern에 이 자리가 없어서 목록도 나오지 않습니다. 목록을 그리지 못하면 목록이 사라졌다가 1분 뒤에 한 번 더 그려 봅니다. 10분 안에 또 실패하면 Tern이 그 자리에 오류와 `Reload` 버튼을 보여 줍니다.
- 상태 표시줄은 입력칸 아래에 있습니다. 버전, 모델, 컨텍스트, 5시간 한도와 주간 한도, 한도마다 다시 채워질 때까지 남은 시간(`↻ 2h5m`), 브랜치가 나오고, 그 밑에 마지막에 한 말이 나옵니다.
- 아직 아무 말도 안 한 채팅에는 카드 위에 큰 LIT 그림이 나오고, 그 밑에 LitGravity의 이름과 버전이 나옵니다. `lit` 작업을 시작하면 6초 동안 그림이 다시 나와 `LIT IGNITED`와 무엇을 시작했는지 알려 줍니다. 높이가 560 px보다 낮은 채팅에는 나오지 않습니다.

채팅마다 자기 것이 있어 나란히 열어도 섞이지 않고, 입력칸과 함께 움직여서 아무것도 가리지 않습니다. `lit`을 쓰지 않은 채팅은 READY로 나옵니다. 상태 줄이 한 줄에 다 안 들어가면 다음 줄로 이어지고, 휴대폰에서는 단계도 그렇게 이어집니다. 좁은 채팅에서는 그림과 뒤쪽 정보가 빠지고, 높이가 460 px보다 낮은 채팅에서는 각각 한 줄만 남습니다. 창을 잘게 나눠서 두 채팅이 창의 같은 가장자리에 닿으면(세로로 쌓은 넷 가운데 가운데 둘처럼) 서로 구별할 수 없어서 그 둘에는 카드가 나오지 않습니다.

| 명령 | 하는 일 |
|---|---|
| `npx @litfamily/litgravity tern install` | 할 일을 보여 주고 y/N을 물은 뒤, Tern이 자기 플러그인 폴더에 복사하게 합니다. 터미널이 없으면 할 일만 보여 주고, `--yes`를 주면 진행합니다 |
| `npx @litfamily/litgravity tern status` | Tern에 카드가 있는지, 어디에 있는지 알려 줍니다 |
| `npx @litfamily/litgravity tern remove` | y/N을 묻거나 `--yes`를 받고 다시 뺍니다. `uninstall`도 함께 뺍니다 |

- `install`과 `update`는 Tern이 있을 때 한 번만 묻고, 아니요라고 하면 기억합니다. 이미 넣은 카드는 `update`가 묻지 않고 새 판으로 바꿉니다.
- LitGravity는 먼저 `PATH`에서 `tern`을 찾고, 없으면 Tern이 스스로 설치되는 자리를 봅니다. macOS는 `/Applications`나 `~/Applications`의 `Tern.app`, Linux는 `~/.local/bin/tern`, Windows는 `%LOCALAPPDATA%\Programs\Tern`입니다. Tern이 없으면 `install`, `update`, `doctor`, `help`에는 Tern 이야기가 나오지 않고, `litgravity tern`을 직접 실행했을 때만 찾지 못했다고 알려 줍니다. Tern을 나중에 깔면 다음번 `install`이나 `update` 때 묻습니다.
- Windows용 Tern의 WSL 탭에서는 WSL 안에도 Tern이 설치되어 있으면 `agy`가 Tern의 채팅으로 열립니다. 그 창은 Windows에 있는 플러그인만 읽습니다. 그래서 WSL에서 `tern install`을 실행하면 두 Tern에 모두 카드를 넣고, 이미 카드를 쓰고 있다면 업데이트할 때 Windows용 Tern에도 넣어 줍니다. 카드는 그 뒤에 여는 WSL 탭부터 보입니다. `tern status`, `tern remove`, `uninstall`도 두 곳을 함께 다룹니다. Windows용 Tern에서 직접 뺀 카드는 `tern install`을 다시 실행할 때까지 넣지 않고, 휴대폰용 부분은 이 방법으로 들어가지 않습니다. WSL 안에 Tern이 없다면 agy의 원래 화면이 나오고 켜 둔 LitGravity 상태 표시줄도 그대로 보이며, LitGravity는 Windows용 Tern을 건드리지 않습니다.
- 직접 만들었거나, 링크로 걸었거나, 고친 `litgravity` 플러그인은 바꾸지도 지우지도 않고 자리만 알려 줍니다.
- 휴대폰의 Tern을 이 컴퓨터에 연결하면 거기에도 카드와 상태 표시줄이 나옵니다. 휴대폰에 설치할 것은 없습니다. 휴대폰은 컴퓨터의 플러그인을 돌리지 않지만 스타일 파일은 받기 때문에, 카드를 실어 나르는 작은 플러그인 `litgravity-phone`이 하나 더, 첫 번째와 함께 들어가고 함께 빠집니다. 휴대폰의 카드는 10초쯤 안에 따라오고 움직이지 않으며, 마지막 도구와 시간은 빠지고, 글꼴은 Tern의 기본 글꼴입니다. 상태 표시줄은 필요한 만큼 다음 줄로 이어지고, 키보드가 올라오면 각각 한 줄만 남으며, 최근 채팅 여덟 개쯤까지 카드가 나옵니다. 컨텍스트와 한도는 이 컴퓨터에 열려 있는 Tern 창을 거쳐 오므로, 열린 창이 없으면 `--%`로 나옵니다. Windows에서는 휴대폰용 부분이 파일 링크라서 개발자 모드나 관리자 권한이 있어야 들어갑니다. 없으면 카드는 컴퓨터에만 나오고, 설치기가 그렇게 알려 줍니다.
- 카드는 이 컴퓨터에서 도는 채팅에만 나옵니다. ssh로 다른 컴퓨터에 연결한 칸의 채팅과 다른 컴퓨터의 Tern 창에는 나오지 않습니다.
- agy는 컨텍스트, 쿼터, 비용을 자기 상태 표시줄에만 알려 주고 훅에는 알려 주지 않습니다. 컨텍스트는 Tern이 채팅 입력칸에 보여 주는 값을 읽고, 한도도 거기에 나오면 읽습니다. 거기에 없는 숫자는 `--%`로 나옵니다. 비용은 나오지 않습니다. 도구 이름은 도우미의 것도 끝난 뒤에 나오고, 도우미를 보내는 호출만 도는 동안에도 보입니다. 도우미는 시작할 때부터 agy가 끝났다고 알려 올 때까지 나옵니다.
- 훅은 칸마다 작은 파일 하나를 `~/.local/state/litgravity/tern/`(`$XDG_STATE_HOME/litgravity/tern/`)에 둡니다. 카드와 목록에 나오는 이름, 개수, 시각, 도우미가 맡은 일과 뒤에서 도는 명령의 짧은 이름, 다음 할 일의 제목, 마지막에 한 말의 앞 120자가 들어 있습니다. 비밀 값은 가리고 전체 경로는 줄여서 적으며, 당신만 읽을 수 있습니다. 같은 폴더의 `times.json`에는 일의 종류마다 걸린 시간(초)만 들어 있습니다. 휴대폰에 보일 카드는 같은 폴더의 `phone.css`에 있고, 휴대폰이나 다른 컴퓨터가 이 Tern에 연결되어 있는 동안에는 Tern의 연결로 그 기기에 전해집니다. 칸의 파일은 채팅이 끝나면 Tern이 지우고, 하루가 지난 파일은 다음 새 대화가 시작될 때 지워집니다.
- 채팅 안에서 agy가 다른 agy를 실행하면, 채팅의 다음 단계까지 그쪽 상태가 보일 수 있습니다.
- agy의 Tern 채팅에서는 자동 인계가 시작되지 않습니다. agy가 거기서는 훅에 컨텍스트 창 크기를 알려 주지 않기 때문입니다. `tern plain agy`는 agy의 원래 화면을 띄우고, 상태 표시줄이 켜져 있으면 거기서는 자동 인계가 됩니다. 그래서 채팅 안의 줄에는 `handoff@N%`가 없습니다.
- 목록의 아이디어는 [`mmnavarr/overseer`](https://github.com/mmnavarr/overseer)(MIT, 커밋 `0edc0536b278e274a0db3763c32674f79b5b21e8`)에서 얻었습니다. 에이전트마다 상태를 한곳에 모으고, 도우미를 보낸 쪽 아래에 두고, 기다리는 쪽을 맨 앞에 세우고, 누르면 그리로 가는 점입니다. 코드나 글은 가져오지 않았습니다.

## lit 한 턴이 도는 방식

대화를 돌리고 모델을 고르는 것은 여전히 agy입니다. LitGravity는 직접 읽을 수 있는 평범한 파일로 정해진 순서를 더하므로, 어디까지 했는지 다시 설명하거나 무엇이 실제로 돌아가는지 손으로 확인할 일이 줄어듭니다.

| agy가 하는 일 | lit이 더하는 일 |
|---|---|
| 한 줄만 치면 빠르게 시작합니다 | 첫 편집 전에 `plans/`에 계획을 적습니다 |
| 대화가 길어져 컨텍스트가 차면 지난 대화를 잊습니다 | 다음 턴이 읽을 `.litgravity/` 인계를 남깁니다 |
| 모델이 그렇다고 하면 끝냅니다 | 계획에 맞춰 확인하고, 확인하지 못한 곳은 미확인으로 표시합니다 |

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/litgravity/diagrams/lit-route.ko.dark.png">
    <img src="./assets/litgravity/diagrams/lit-route.ko.light.png" width="900" alt="agy에서 lit 한 턴이 도는 흐름도. lit plan a tiny todo app을 입력하면 PreInvocation 훅이 대화 기록에서 프롬프트를 읽고 lit-plan/SKILL.md를 먼저 읽으라는 단계 하나를 주입한다. 모델 호출 뒤 PreToolUse 훅이 invoke_subagent 직전에 확인하고 하위 에이전트 11종 가운데 하나를 시작하게 두는데, lit-plan 중에는 읽기 전용만 허용한다. 도구 호출마다 PostToolUse 훅이 .litgravity/ledger/<conversation>.jsonl에 한 줄을 기록한다. PostInvocation 훅은 경계와 문장을 검사해 plans/ 밖에서 바뀐 파일을 사용자에게 알리고 그대로 두라고 모델에게 요청한다(턴마다 최대 두 번). Stop 훅은 남은 일이 있는지 묻는다. 붙잡으면 턴이 이어지고(연속 최대 세 번, pause로 풀림), 풀어 주면 턴이 끝난다. 아래 다음 턴들: plans/<slug>.md에 대한 lit start, 다섯 레인(goal, qa, quality, security, context)의 lit review, .litgravity/handoff/latest.md를 쓰는 lit handoff, 그리고 다음 대화에 그 메모의 내용을 넣어 주는 SessionStart 훅.">
  </picture>
</p>

agy는 플러그인에 프롬프트 자체를 받는 훅을 주지 않으므로, PreInvocation 훅이 그 턴의 첫 모델 호출에서 방향을 잡고 나머지 훅은 턴의 한 순간씩을 맡아 지켜봅니다. 순간마다 나중에 열어 볼 수 있는 파일(계획, ledger, 인계 메모)이 남고, 다음 턴들은 이 파일에서 이어 갑니다.

- **`lit start`** 는 계획대로 만들고, 테스트와 실제 화면 확인으로 검증합니다. 아무도 확인하지 못한 부분은 미확인으로 표시합니다.
- **`lit review`** 는 결과를 다섯 레인으로 검토합니다.
- **`lit handoff`** 는 무엇을 만들었고 어떻게 확인했고 무엇이 남았는지 `.litgravity/handoff/latest.md`에 적습니다. 다음 대화의 SessionStart 훅이 그 메모를 대화에 넣어 주며, 믿을 수 없는 기록으로 표시해 저장소와 맞는지 확인하게 합니다.

### 한 턴이 대신 해 주는 다섯 가지

프롬프트 하나에 일이 여러 가지 섞여 있을 때가 많습니다. `lit explain the export code and draw its data flow`에는 설명 스킬과 다이어그램 스킬이 둘 다 필요합니다. lit-loop가 기본 루프이고, 말이 맞는 스킬은 모두 그 동반 스킬로 순서대로 붙습니다. 동반 스킬이 8개를 넘거나 메모가 3,000바이트를 넘을 때만 잘라 내고, 잘라 낸 것은 이름을 댑니다. 거절한 결과물(`but no slide deck`, `don't make slides`)이나 묻기만 한 결과물은 빠집니다. 계획에 오른 스킬은 하나씩 한 번 정리됩니다. 모델의 `Skills: <id> use` 줄이 메모에 담긴 핵심 단계를 따른다고 밝히거나, SKILL.md를 읽거나, `SKIP <id>: <reason>`을 씁니다. 셋 다 하지 않았으면 Stop 훅이 턴을 한 번 붙잡습니다. 계획은 그 턴 동안만, 턴이 질문으로 끝났다면 당신의 답까지 이어집니다. wjgoarxiv-skills로 옮겨 간 스킬은 설치했을 때만 목록에 오르고, 설치하지 않았다면 설치하는 한 줄이 대신 붙습니다. 라우터가 잘못 고르면 직접 이름을 대면 됩니다: `lit +comprehend +diagram <task>`.

머리 하나로는 모자란 질문도 있습니다. `ultra-brainstorm <주제>`는 먼저 이번 실행이 할당량을 얼마나 쓸지 보여 주고, 아이디어 에이전트를 몇 개 띄울지 묻습니다(권하는 최소는 100개). 숫자를 답하면 `run_workflow` 스크립트 하나를 씁니다. agy의 가장 싼 모델 등급에서 작은 에이전트 수백 개가 저마다 다른 렌즈로 주제를 보고, 정리 에이전트가 아이디어를 묶음으로 합치고, 심사 에이전트 하나가 묶음에 점수를 매깁니다. 받는 것은 상위 목록과 질문 하나입니다. `run_workflow`가 없는 빌드에서는 막혔다고 말하고 `lit brainstorm`을 권합니다.

`lit team <목표>`를 치면 이 대화가 팀장이 됩니다. 목표를 나누고, 조각을 서브에이전트로 돌릴지, 워크플로 하나로 돌릴지, herdr 창으로 돌릴지(herdr 안에서 `herdr`가 PATH에 있을 때만), 같은 파일을 만지면 작업 트리를 따로 쓸지 스스로 정합니다. 그다음 지시를 쓰고, 지켜보고, 합치고, 확인한 뒤 짧은 보고 하나를 줍니다. 팀원은 커밋하지 않습니다.

이제 계획은 끝났는지를 기계가 확인할 수 있는 모양으로 적습니다. `## Done when` 블록에 `npm test` 같은 명령 하나를 씁니다. 승인할 때 lit-plan이 이를 목표 문장으로 바꾸고, 애매한 말과 바깥으로 내보내기만 하는 단계는 거절한 뒤 `Approve plan and start work? (yes / yes goal / no)`라고 묻고, 다음 줄에 걸 목표를 보여 줍니다. `yes`는 목표 없이 그 계획으로 start-work를 시작하고, `yes goal`은 시작하면서 목표도 겁니다. `goal: native` 줄이 있는 계획은 대신 `Approve plan, start work and set goal: /goal <cond>? (yes / edit / no)`라고 묻고, 그 `yes`가 둘 다 합니다. 물어본 대화에서만 답할 수 있습니다. 답하기 전에 `review-plan plans/<slug>.md`(또는 `lit plan review`)로 계획을 읽기 전용으로 리뷰할 수 있고, 이 리뷰는 행마다 누가 실행하는지도 점검합니다. 확인 명령을 목표로 만들 수 없으면 질문이 `Approve plan and start work? (yes / no)`로 줄고, 왜 그런지 한 줄이 붙습니다. 시작이 거절되면(계획이 없거나 이 대화가 이미 start-work를 돌리는 중) 목표도 걸리지 않습니다. 훅은 agy의 `/goal`을 대신 칠 수 없어서 답장에 붙여 넣을 한 줄을 주고, LitGravity는 턴이 끝날 때마다 같은 조건을 확인해 달성되면 알려 줍니다. 답하기 전에는 프로젝트의 어떤 명령도 돌지 않고, 열린 행이 하나도 없는 계획은 시작 질문만 받습니다. `lit cancel`은 LitGravity가 건 목표만 지우고, 직접 건 목표는 건드리지 않습니다.

`lit now`는 일이 어디까지 왔는지, 지금 내가 할 일이 무엇인지 알려 줍니다. 자세한 답은 [지금 상황 보기](#지금-상황-보기)에 있습니다. 경로나 파일 이름 안의 경로 단어(`lit continue plans/2026-12-19-export.md`, `lit-loop.md`)는 경로를 고르지 않습니다.

### 계획 턴이 할 수 있는 일

`lit plan` 턴은 계획만 합니다. agy에는 쓰기가 일어나기 전에 안전하게 멈출 방법이 없어서([한계](#지금-agy가-막아-두는-것-자세히) 참고), 대부분은 먼저 요청하고 나중에 확인하는 방식입니다.

- 라우터는 모델에게 `plans/`와 `.litgravity/` 아래에만 쓰고 셸은 읽기 전용 명령만 쓰라고 알립니다. 쓰기나 명령을 실제로 허락할지는 여전히 사용자의 승인 확인이 정합니다.
- 모델 호출이 끝날 때마다, 그리고 턴이 끝날 때 경계 검사가 턴 시작 때의 작업 공간 상태와 지금을 비교합니다. `plans/` 밖에서 바뀌거나 지워진 파일은 보고되고, 모델은 그 파일을 사용자에게 알리고 그대로 두라는 요청을 받습니다. 턴당 최대 두 번입니다. 디스크에 아무것도 바꾸지 않은 명령은 이 검사에 흔적을 남기지 않습니다.
- 하위 에이전트는 읽기 전용이 아니면 시작 전에 거절됩니다. 허용되는 것은 lit-planner, librarian-researcher, lit-verifier, quality-reviewer, 한국어 글 에이전트입니다.

경로 상태는 프로젝트 밖의 `~/.local/state/litgravity/`에 있어서, 계획 턴이 다루라고 안내받는 파일과 떨어져 있습니다. 그 상태가 손상되면 하위 에이전트 제한과 계획 게이트는 켜진 채로 남고, 사라지면 훅이 옆에 둔 경로 기록을 대신 읽습니다.

### 붙잡힌 턴과 ledger

공정 설비로 생각하는 편이 편하다면, 같은 흐름을 플랜트로 그려 두었습니다. 프롬프트가 원료로 들어오고, PreInvocation 라우터가 헤더 노릇을 하며, 경로 단어마다 해당 용기로 가는 라인이 열립니다. 읽기 쉽게 하려고 단계를 한 줄로 이어 그렸지만, agy에서는 단계마다 따로 입력하는 `lit` 프롬프트이고 보통 다음 턴에 옵니다.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="./assets/litgravity/schematic/lit-plant.ko.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="./assets/litgravity/schematic/lit-plant.ko.png">
    <source media="(prefers-color-scheme: dark)" srcset="./assets/litgravity/schematic/lit-plant-loop.ko.dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./assets/litgravity/schematic/lit-plant-loop.ko.webp">
    <img src="./assets/litgravity/schematic/lit-plant-loop.ko.webp" width="900" alt="agy의 lit 워크플로를 공정 흐름도로 그린 그림. lit 프롬프트와 지난 인계 메모가 PreInvocation 라우터로 들어간다. 위쪽 헤더에서 경로 단어마다 라인이 내려가 lit plan은 lit-plan, lit start는 start-work, lit review는 review-work 용기로, lit handoff는 lit-handoff 유닛으로 간다. lit-plan과 start-work 사이에는 분석계 AIC-101(Stop: 계획 파일 있나?)이 삼방 밸브를 움직여 턴을 풀어 주거나 되돌리고, start-work와 review-work 사이에서는 AIC-102(Stop: 열린 행 있나?)가 같은 일을 한다. 용기마다 샘플 라인이 PostToolUse ledger(.litgravity/ledger/<conversation>.jsonl)로 내려간다. lit-handoff 유닛은 latest.md를 도면 밖으로 내보낸다. 스트림 표에는 경로마다 스킬, 산출물(plans/<slug>.md, 계획 행 체크와 테스트 실행, file:line을 앞세운 발견 사항, .litgravity/handoff/latest.md), Stop 훅이 붙잡는지가 정리되어 있다. 움직이는 버전에서는 모든 스트림을 따라 점선이 흐른다.">
  </picture>
</p>

용기마다 샘플 라인이 ledger로 빠지고, 인계 메모는 오른쪽으로 나가 다음 대화를 기다립니다. 용기 사이에서는 Stop 훅의 분석계 두 대가 일이 남은 턴을 붙잡습니다.

| 경로 | 끝에서 붙잡히는 동안 |
|---|---|
| lit-plan | `plans/<slug>.md`가 아직 없습니다 |
| start-work | 승인된 계획에 열린 행이 있습니다 |
| litgoal, lit-loop | 목표 기록에 열린 기준이 있습니다 |

계획 턴과 목표 턴은 진전 없이 연달아 최대 세 번 붙잡힙니다. `pause`라고 말하거나 ledger에 `BLOCKED at row N:`, `PAUSED at row N:`, `CANCELLED:`를 적으면 풀립니다. 아래 갈무리는 아무것도 쓰지 않은 계획 턴이 실제로 붙잡힌 모습입니다.

<p align="center"><img src="./assets/litgravity/handoff-hold.webp" width="960" alt="터미널 갈무리. 계획 파일 없이 끝난 lit plan a tiny todo app 프롬프트 뒤에 Stop 훅이 decision continue와 계획 파일을 요구하는 lit-plan 게이트 사유로 답합니다. 아래쪽에는 read_file 도구 호출을 기록한 ledger 한 줄이 보입니다." /></p>

## 자리를 비운 사이 끝나는 start-work

계획을 승인하면 start-work는 당신 없이 끝까지 가도록 만들어져 있습니다. 턴이 끝날 때마다 Stop 훅이 계획을 보고, 다음 열린 행으로 모델을 한 번 밀어 줍니다. 모든 행에 체크가 되고 계획의 `## Done when` 검사(예: `` check: `npm test` ``)가 통과하면, 실행은 한 줄을 남기고 스스로 닫힙니다. 두 번 밀어도 바뀐 것이 없으면 실행이 마무리됩니다. 기본 형태에서는 아래의 보고서 하나로, 묻는 형태에서는 받은편지함 하나로 끝납니다. 그냥 `stop here`나 `멈춰`라고 하면 멈추고, `lit pause`와 `lit resume`은 멈추고 다시 깨웁니다.

**기본값: 아무에게도 묻지 않습니다.** 직접 입력해 시작한 실행은 zero-touch입니다. 1번 행 전에 훅이 작업 공간 파일의 복원 지점을 비공개 git 저장소 `.litgravity/snapshots.git`에 저장합니다. `.env`, 키, `node_modules`, 5 MB가 넘는 파일은 빠집니다. 작업 공간이 500 MB나 파일 5만 개를 넘으면 나머지가 들어갈 때까지 가장 큰 폴더부터 뺍니다. 뺀 폴더는 시작 메모와 끝 보고서에 이름이 나옵니다. 그 안에서 바꾸거나 지운 것은 되돌릴 수 없으며, 실행은 그런 폴더를 지울 수 없습니다. 그다음 모델이 로컬 단계를 모두 스스로 실행하고, 다음만 따로 둡니다. push, 태그, 배포, 버전 올리기, 릴리스. agy 자체 설정에 쓰기. 기록을 바꾸는 git 명령. 계획의 Run charter가 허락하지 않은 커밋. 비밀값과 설정 파일. `.git` 안이나 프로젝트와 임시 폴더 밖에 쓰기. 내려받은 것을 바로 셸에 넘기기. `sudo`. 저장된 자격 증명을 출력하는 명령. 따로 둔 단계는 "did not run"으로 기록되고, 아무도 답을 기다리지 않습니다.

더 할 수 있는 행이 없으면 실행은 보고서 하나로 끝납니다. 한 일, 남은 행과 그 이유, 따로 둔 단계를 직접 실행할 수 있는 명령으로, 그리고 파일을 되돌리는 한 줄입니다.

```bash
node <플러그인 폴더>/hooks/lib/restore.mjs <실행 id> --workspace <폴더>
```

`--exact`를 붙이면 실행이 새로 만든 파일도 치웁니다. 복원은 아무것도 지우지 않습니다. 바꾸거나 치운 파일은 `.litgravity/restored-over/<실행 id>-<시각>/`로 옮기고, 답에 그 폴더를 적습니다. 복원 지점에 든 파일은 모두 저장된 내용으로 돌아가며, 실행 뒤에 당신이 고친 파일도 마찬가지입니다. 실행 뒤에 새로 생긴 파일은 `--exact`를 붙이지 않으면 그대로 남습니다. 복원 지점은 최근 다섯 개를 남깁니다. git이 없거나 복원 지점을 저장하지 못하면 실행은 그 사실을 한 번 알리고 아래의 묻는 형태로 돌아갑니다. agy는 쉘 명령이 돌기 전에 훅이 막을 길을 주지 않으므로, 따로 두는 목록은 모델에게 지침으로, 그리고 모델이 보류한 단계를 거르는 검사로 전달됩니다. 모델이 보류하지 않고 실행한 명령에는 복원 지점이 안전망입니다.

**묻는 형태.** 대신 묻기를 원하면 `npx @litfamily/litgravity config autonomy ask`를 실행합니다(`zero-touch`로 되돌리고, 값 없이 쓰면 지금 방식을 보여 줍니다). 거기에 저장한 값이 기본값보다 우선합니다. 그러면 모델이 실행에 허락되지 않은 단계를 보류하고, 받은편지함이 그것을 보여 줍니다. 두 형태 모두에서 당신이 필요한 행에는 `BLOCKED:` 줄을, 아무도 끝낼 수 없는 행에는 `IMPOSSIBLE:` 줄을 답니다. 보류는 모델에게 달려 있습니다. agy가 명령을 먼저 막을 수 없기 때문입니다. 훅이 확실히 쥐고 있는 것은 보류한 단계를 그 뒤에 어떻게 다루느냐입니다. 그냥 읽기만 하는 명령은 보류하지 않고, 모델에게 실행하라고 합니다. 받은편지함은 실행할 수 있는 단계에 번호를 매겨 단계 구분마다 8개까지, 로컬 `[B]`부터 보여 주고, 훅이 확인할 수 없는 단계는 이유와 함께 보류 한 줄로 묶습니다. 비밀값이 든 단계는 그 자리를 `[secret]`으로 가린 채 저장되고 보이며, 절대 실행되지 않습니다. 당신은 아래 중 하나를 입력해 답합니다.

| 입력 | 하는 일 |
|---|---|
| `lit approve` | 마지막 받은편지함이 보여 준 로컬 단계를 실행합니다. 새 파일과 폴더, 이름을 적은 파일의 `git add`입니다 |
| `lit approve x` | 정확히 이것만 입력해야 합니다. 마지막 받은편지함이 보여 준 `[X]` 단계를 하나씩 `/bin/sh`로, 시간 제한을 두고 실행합니다 |
| `lit deny` | 미뤄 둔 단계를 모두 버리고, 같은 단계는 이번 실행 동안 계속 거절합니다 |
| `lit clear` | 미뤄 둔 목록을 비우기만 합니다. 아무것도 거절하지 않으므로 같은 단계를 다시 넣어 둘 수 있습니다 |
| `lit skip-row [N]` | 막힌 행(또는 N번 행)을 건너뜀으로 체크합니다 |
| `lit pause`, `lit resume` | 실행을 잠재우고, 다시 깨웁니다 |

agy는 받은편지함을 모델에게만 보여 줍니다. 그래서 당신이 보는 것은 모델이 옮겨 적은 목록입니다. 그리고 `lit approve x`는 그 단계를 agy 자체의 승인 창 바깥에서 실행합니다. 입력하기 전에 프로젝트 폴더에서 `npx @litfamily/litgravity inbox`를 실행해 보세요. 각 답이 무엇을 실행할지, 모델을 거치지 않고 훅이 가진 목록 그대로 보여 줍니다. `lit approve x`의 답장은 보여 준 단계 중 몇 개를 실행했는지로 시작합니다. `lit cancel`은 어느 형태에서든 열린 실행을 끝냅니다. 계획을 저장한 뒤 2시간 안에 `go`만 입력하면 `yes`와 똑같이 그 계획의 승인 질문에 답합니다.

계획에 `Run charter: commit on <branch> in <repo>` 줄이 있으면, 당신이 `yes`라고 답한 뒤 그 브랜치에 커밋할 수 있습니다. 작업 폴더 밖의 저장소여도 됩니다. 목표는 `yes goal`이나, `goal: native` 줄이 있는 계획에 대한 `yes`로만 걸리고, 그 목표는 실행이 당신을 기다리거나 30턴이 지나면 스스로 끝납니다. 자식 레인은 `invoke_subagent` 호출부터 그 호출이 돌아올 때까지 실행 중으로 세고, 끝난 실행도 그 레인을 기다립니다. 단계 구분, 한계, 그리고 agy가 여기서 못 하는 일은 [자동 실행과 미뤄 둔 단계](#자동-실행과-미뤄-둔-단계)에 있습니다.

`lit` 없는 프롬프트는 조용합니다. 예외는 둘입니다. 상황만 묻는 메시지에는 [`lit now`의 답](#지금-상황-보기)이 나옵니다. 그리고 "plot this csv" 같은 요청에 맞는 확장을 설치해 두었으면 훅이 그 확장을 알려 주고 모델이 고르게 두며, "none"도 늘 함께 줍니다. 핵심 스킬은 `lit` 없이는 권하지 않고, 맞는 것이 없으면 아무것도 붙이지 않습니다.

### 실행이 보여 주는 화면

계획된 실행(`lit plan`, 그다음 `yes`) 중에는 에이전트가 당신 없이 계속 가고, 기본값에서는 아무에게도 아무것도 묻지 않습니다. 1번 행을 시작하기 전에 LitGravity가 작업 공간 파일의 복원 지점을 저장합니다. 그다음 모델이 로컬 단계를 모두 스스로 실행하고, 되돌릴 수 없거나 기기 밖으로 나가는 소수의 단계(push, 태그, 배포, 버전 올리기 등)만 따로 둡니다. 실행이 할 수 있는 일을 마치면 보고서 하나가 한 일, 남은 일과 그 이유, 따로 둔 단계, 파일을 되돌리는 명령 한 줄을 알려 줍니다.

그런 단계를 직접 정하고 싶으면 `npx @litfamily/litgravity config autonomy ask`로 묻는 형태로 바꿉니다. 그러면 실행이 그런 단계를 하나씩 보류하고, 훅이 적어 두고, 보류한 단계를 모두 전체 명령과 그것을 처리하는 답과 함께 한 목록으로 보여 줍니다. 아래 그림 둘은 묻는 형태이고, 셋째는 터치 없는 종료 보고서입니다. (agy에는 사람에게 글을 그려 주는 훅이 없어서 이 메시지는 모델에게 가고, 모델이 목록을 되풀이해 알려 줍니다.)

<table>
<tr><td valign="top"><img src="./assets/litgravity/showcase/run-park.webp" width="860" alt="모델에게 전달되는 훅 메시지 하나. 계획의 3번 행이 아직 열려 있는 동안 보류한 단계를 적어 두었다고 알려 줍니다." /><br /><b>start-work</b> · 행이 열려 있는 동안 적어 둔 보류 단계</td></tr>
<tr><td valign="top"><img src="./assets/litgravity/showcase/run-end.webp" width="860" alt="차례로 나온 훅 메시지 둘. 기다리는 행, 보류한 단계 넷, 답 lit approve x, lit deny, lit skip-row, lit pause가 든 실행 끝 목록과, 모든 행에 체크가 들어가고 node ok.mjs가 통과해 계획이 끝났다는 마지막 줄입니다." /><br /><b>start-work</b> · 마지막 목록, 그리고 닫는 줄</td></tr>
<tr><td valign="top"><img src="./assets/litgravity/showcase/run-end-report.webp" width="860" alt="터치 없는 종료 보고서. 계획은 4행 중 3행이 끝나고 4행은 BLOCKED로 남으며, 건너뛴 단계 둘(git push와 npm publish, 둘 다 실행되지 않음)이 거부 규칙과 함께 적히고, restore.mjs 명령이 든 복원 지점 줄과 아무것도 답을 기다리지 않는다는 마지막 줄이 붙습니다." /><br /><b>start-work</b> · 터치 없는 종료 보고서, 기다리는 것 없음</td></tr>
</table>

## 자동 실행과 미뤄 둔 단계

승인된 계획의 start-work 실행은, 계획이 끝났다고 말할 때까지 Stop 훅이 몰고 갑니다. 전체 계약은 `plugin/skills/start-work/references/autopilot.md`에 있고, 여기는 짧게 줄인 것입니다.

- **닫기.** 모든 행이 체크되고 `## Done when`의 `` check: `<cmd>` `` 줄이 0으로 끝나면 한 줄을 남기고 닫힙니다. 검사는 평범한 테스트 명령이어야 합니다(`npm test`, `npm run <script>`, `node --test …`, `pytest`, `cargo test`, `go test`, `make test` 등). 셸 없이 돌고 20초에서 멈춥니다. Stop에 주어진 시간이 30초이고, 그중 7초를 목표 확인에 쓸 수 있기 때문입니다. 시간을 넘긴 검사는 "끝났다고 증명되지 않음"으로 남습니다. 아직 도는 하위 레인이 있으면 닫히지 않습니다. 레인은 `invoke_subagent`의 PreToolUse에서 열리고 그 호출이 돌아올 때 끝나며, 도는 레인은 레인 파일에서 빠지지 않습니다. 닫는 줄은 한 문장입니다. 따로 둔 단계가 셋 이하면 이름을 대고, 그보다 많으면 개수와 함께 `.litgravity/ledger/`를 가리킵니다.
- **밀기와 받은편지함.** 계획 상태가 그대로이면 최대 두 번 밀고, 받은편지함을 한 번 보여 준 뒤 조용히 있습니다. 새로 체크된 행, 새로 미뤄 둔 단계, 30분 동안 말이 없는 레인은 새 상태입니다.
- **계획 사전 점검과 실행 중 점검.** 이미 있는 계획에 `lit crucible`을 쓰면 더는 기획 문서를 만들지 않습니다. 체크된 행이 없는 계획에는 25줄 이내의 사전 점검(premortem)이 나옵니다. 실패하기 쉬운 원인 최대 다섯 가지(각각 계획 행과 작은 확인 하나), 실행이 사용자를 기다릴 곳, 멈춰야 할 신호입니다. `Nothing serious found.`도 올바른 답입니다. 이 대화의 실행이나 체크된 행이 있는 계획에는 `CONTINUE`, `FIX`, `STOP` 중 정확히 하나가 나옵니다. 판단은 새로 띄운 읽기 전용 `lit-verifier` 하위 에이전트가 하고, 대화 자신의 요약이 아니라 파일 경로와 `git` 원문 출력만 받습니다(쓸 수 있는 하위 에이전트가 없으면 대화가 직접 판단했다고 답에 적습니다). `FIX`는 계획 줄만 고치며, 목표·범위·`Run charter:`·`## Done when` 점검을 건드리기 전에는 먼저 묻습니다. `STOP`은 해당 행 아래에 `BLOCKED: <결정할 것>`을 씁니다. 실행을 끝내지도, 행을 체크하지도 않습니다. 계획 경로를 적으면 그 계획이 우선이고, 다음은 이 대화의 실행, `yes`를 기다리는 계획, 열린 계획이 하나뿐일 때의 그 계획입니다. 열린 계획이 여럿이고 경로가 없으면 한 번 묻고, 읽을 수 있는 계획이 아닌 경로는 다른 계획으로 바꾸지 않고 찾을 수 없다고 알립니다. `lit crucible.test.ts is failing`처럼 파일 이름이 붙은 말은 이 경로를 타지 않습니다. lit-plan 턴이 아니므로 돌고 있는 start-work는 경로와 Stop 홀드, 워크플로 스택 위치를 그대로 지키고, 뒤이은 `lit plan`은 전체 계약을 받습니다. Stop 훅은 행마다 한 번, 바뀌지 않은 행의 두 번째 밀기에서 이 점검을 권합니다. 첫 번째 밀기, 새 실행의 첫 밀기, 행이 체크되고 있는 동안에는 권하지 않습니다. 이 권유는 모델에게 가는 글입니다. agy에는 사용자에게 글을 보여 주는 프롬프트 시점 훅이 없고, 밀기를 보는 훅은 Stop뿐입니다. 훅이 못 보는 두 순간(되돌리기 어려운 단계 직전, 계획이 믿은 사실이 틀린 것으로 드러났을 때)은 start-work 글에 적혀 있습니다. lit-plan은 행이 여덟 개 이상이거나 push, 배포, 마이그레이션, 삭제 행이 있는 계획 아래에 `lit crucible plans/<slug>.md`를 안내합니다.
- **행.** 행 아래 `BLOCKED: <필요한 것>`은 사용자의 답으로 풀 수 있다는 뜻이고, `IMPOSSIBLE: <이유>`는 어떤 답으로도 못 푼다는 뜻입니다. `WAITING-ON-USER:`로 시작하는 답장은 받은편지함을 부릅니다.
- **무확인 실행(직접 입력한 시작의 기본값).** LitGravity 데이터 폴더의 `config.json`에 `"autonomy": "zero-touch"` 또는 `"ask"`를 적으면 그 값이 이깁니다. `npx @litfamily/litgravity config autonomy ask`(또는 `zero-touch`)로 바꾸고, 값 없이 쓰면 지금 값을 보여 줍니다. 무확인 실행에서는 1행 전에 훅이 작업 폴더 파일의 복원 지점을 만들고(`.litgravity/snapshots.git`의 비공개 git 저장소, `.env*`, 키, `node_modules`, 5 MB 넘는 파일은 빠지고, 500 MB 또는 파일 5만 개를 넘으면 가장 큰 폴더부터 빼고 이름을 알립니다), 모델이 로컬 단계를 직접 실행하며, 거절 목록에 있는 것만 미뤄 둡니다. 거절 목록은 푸시, 태그, 게시, 버전 올림, 릴리스, 호스트 설정 쓰기, 기록을 바꾸는 git(`reset`, `clean`, `rebase`, `branch -D`, `stash drop`), 실행 헌장 밖의 커밋, 비밀 파일과 설정 파일, `.git` 안이나 작업 폴더와 임시 폴더 밖에 쓰기, 내려받은 것을 셸에 바로 넘기기, `sudo`입니다. 자격 증명을 출력하는 명령(`gh auth token`, `git credential fill`, `git var -l`, `printenv`, 인자 없는 `env` 등)은 ask 모드에서도 거절하며, 어떤 답으로도 실행되지 않습니다. 이런 단계는 "did not run"으로 기록하고 아무에게도 묻지 않습니다. 더 할 수 있는 행이 없으면 실행이 스스로 끝나며 보고서 하나를 냅니다: 끝낸 행, 남은 행과 이유, 직접 실행해 볼 수 있는 건너뛴 명령, 복원 명령(`node <플러그인 폴더>/hooks/lib/restore.mjs <실행 id> --workspace <폴더>`, `--exact`를 붙이면 실행이 만든 파일도 치우며, 바꾸거나 치운 파일은 `.litgravity/restored-over/`에 남습니다). 다음 프롬프트는 평범한 프롬프트입니다. git이 없거나 복원 지점을 만들지 못하면 한 번 알리고 ask 모드로 실행합니다. agy는 `run_command`를 막을 수 없어서, 목록은 모델이 미뤄 둔 단계에 적용하고 모델의 지시문에 적어 둡니다. 모델이 미루지 않고 실행한 명령에는 복원 지점이 유일한 안전망입니다.
- **미뤄 둔 단계.** 모델은 허락되지 않은 단계를 실행하는 대신 `ledger-append.mjs --kind park --command "<cmd>" --cwd <dir>`를 적습니다. `[B]`는 로컬 단계(프로젝트 안의 새 파일과 폴더, 이름을 적은 파일의 `git add`), `[X]`는 그 밖의 전부입니다. 읽어 낼 수 없는 단계는 보류되고, 비밀 파일이나 agy 홈을 가리키는 단계는 거절됩니다. 미루는 줄은 어느 폴더에서 적어도 작업 폴더 루트의 기록에 닿습니다(`--workspace <root>`가 우선). 그냥 읽는 명령(`git -C <dir> log|show|diff|status|grep` 같은 것, 모든 인자가 작업 폴더 안)은 "미루지 말고 실행"이라는 답을 받고, 끝난 실행을 붙잡지 않습니다. `--ext-diff`나 `--textconv`가 붙은 git 읽기는 그냥 읽기로 치지 않습니다. 프로젝트 자체의 test, check, lint, build, typecheck 스크립트(`npm --prefix <package.json이 있는 폴더> <script>` 형태 포함)와 `node|bash|sh|zsh <프로젝트 안의 스크립트 파일>`도 "직접 실행"이라는 답을 받으므로, 모델이 직접 돌릴 수 있는 검사를 사용자에게 넘기지 않습니다. 배포·게시·버전 올림 스크립트, `-c`, 스크립트 없는 셸, 프로젝트 밖 폴더는 그대로 미룹니다. `package.json`에 적힌 다른 스크립트도 같은 답을 받습니다. 다만 이름이 배포처럼 생겼거나(publish, release, deploy, version, push, tag, bump), 스크립트 본문이나 `pre`/`post` 스크립트, `npm run`으로 부르는 스크립트(세 단계까지)가 게시·태그·푸시·버전 올림을 하면 미룹니다. 읽기만 하는 기다림 루프(`until grep -q done logs/run.log; do sleep 30; done`)와 `-u`, `-R`, `+<형식>`만 붙은 `date`도 그냥 읽기이고, 첫 `cd` 앞에서는 `;`로 읽기 명령을 이어도 됩니다(`date; cd src && ls`). 비밀값이 든 단계는 그 자리를 `[secret]`으로 바꿔 저장하고, "it carried a secret"이라는 이유로 보류하며, 절대 실행하지 않습니다. 받은편지함은 실행할 수 있는 단계에 번호를 매겨 단계 구분마다 8개까지 보여 주고, 폴더는 작업 폴더 루트와 다를 때만 적고, 답은 "Answer with one of:" 아래 한 줄에 하나씩 적고, 보류된 단계는 이유와 함께 한 줄로 셉니다. 보류된 단계는 `[B]`나 `[X]`의 상한에 들어가지 않습니다.
- **답.** `lit approve`는 보여 준 `[B]` 단계를 셸 없이 실행합니다. `lit approve x`는 정확히 이것만 입력했을 때 `[X]` 단계도 `/bin/sh`로 따로 묶인 프로세스 그룹에서 실행합니다. 둘 다 마지막 받은편지함이 보여 준 단계만 넣어 둔 순서대로(목록은 등급마다 최신 것부터 보여 줌) 실행하고, 단계마다 다시 확인하고, 25초 안에 멈춥니다. 실패한 단계는 같은 프롬프트에서 넣어 둔 뒤쪽 단계만 멈춰 세우고(그 단계들은 그대로 남습니다), 다른 단계는 계속 실행하며, 답장은 실패한 단계를 모두 밝힙니다. 답한 목록을 그린 뒤에 같은 종류의 단계가 더 들어왔거나 목록을 보여 준 지 30분이 넘었다면 아무것도 실행하지 않고 목록을 다시 보여 줍니다. 다만 오래된 목록이라도 대기 중인 단계 전부와 같고, 보여 준 그대로 push나 tag만 한다면 그 답을 받아들입니다. 12시간 동안 다시 넣지 않은 단계는 목록에서 빠집니다. 넣어 둔 뒤에 단계가 가리키는 파일이 바뀌었거나 복사·이동·리디렉션 대상이 새로 생긴 단계는 실행하지 않고 빼며, 무엇을 뺐는지 알려 줍니다. 그 단계를 다시 넣으면 한 번 더 보여 준 뒤 실행합니다. 직접 입력한 프롬프트에 전체 경로로 적은 파일은 그 실행 동안 보류 없이 읽을 수 있습니다. 그 파일 하나만이며, 폴더나 비밀 파일, 붙여 넣은 글 속의 경로는 해당하지 않습니다. 열린 실행이 없을 때 두 답과 `lit deny`는 아무것도 시작하지 않고 그렇다고 한 줄로 말합니다. `lit approve x`는 agy 자체의 승인 창 바깥에서 실행하고, 답장은 "ran N of M listed [X] steps"로 시작합니다. `npx @litfamily/litgravity inbox`는 각 답이 무엇을 실행할지 모델을 거치지 않고 훅이 가진 목록 그대로 보여 주므로, 모델이 옮겨 적은 받은편지함과 맞춰 볼 수 있습니다. `lit deny`는 몇 단계를 지웠는지 말하고, 같은 폴더의 같은 명령을 이번 실행 동안 거절합니다. `lit cancel`은 이 폴더나 그 위 폴더에서 찾은 열린 실행을 어느 대화의 것이든 닫고, 넣어 둔 단계는 실행하지 않고 지우며, LitGravity가 그 실행에 건 목표를 지웁니다(agy 자체의 `/goal`은 직접 `/goal clear`로 지웁니다). 무엇을 닫았는지, 또는 어디를 찾아봤는지 한 줄로 말합니다. `lit skip-row [N]`, `lit pause`, `lit resume`은 이름대로 합니다. `lit clear`는 보류된 단계까지 미뤄 둔 목록을 비우고 몇 개를 지웠는지 말하며, 아무것도 거절하지 않으므로 같은 단계를 다시 넣어 둘 수 있습니다. 한국어로도 됩니다: `lit 승인`, `lit 거절`, `lit 비우기`, `lit 멈춤`, `lit 재개`. 실행 상태 파일이 망가지면 어떤 답도 아무것도 실행하지 않습니다. 이때 `lit cancel`을 입력하면 그 실행이 끝나고, 망가진 파일은 옆에 `<conversation>.run.json.unreadable`로 남습니다.
- **실행 헌장.** `Run charter: commit on <branch> in <repo>`가 있으면 그 브랜치에 커밋할 수 있습니다. 작업 폴더 밖의 저장소여도 됩니다(`git -C <repo> add|commit`, 또는 `cd <repo> && …`). `git add <폴더>`는 파일마다 확인하고, 폴더에 자격 증명 파일이 있으면 거절합니다. 다른 브랜치, amend, push, tag는 계속 미뤄지고, `-F` 메시지 파일은 그 저장소나 실행의 임시 폴더 안에 있어야 합니다. lit-plan이 질문한 뒤 당신의 `yes`나 `yes goal` 전에 이 줄이 바뀌면 효력이 없습니다.
- **agy 목표.** 목표는 `yes goal`이나, `goal: native` 줄이 있는 계획에 대한 `yes`로 걸리고, 조건은 스스로 끝납니다: `…, or the latest reply starts with WAITING-ON-USER:, or after 30 turns`.
- **agy가 허락하지 않는 것(BLOCKED).** PreToolUse가 판단을 건너뛸 수 없어서, 모델이 미뤄야 할 단계를 실행하는 것을 막지 못합니다. 미루기는 안내입니다. Stop의 글은 모델에게만 가므로, 받은편지함은 모델이 다시 적어 줘야 합니다. 어떤 훅도 `/goal`을 칠 수 없습니다.

**`lit` 없는 프롬프트의 힌트.** 상황만 묻는 메시지에는 [`lit now`의 답](#지금-상황-보기)이 나옵니다. 그 밖에 `lit`로 시작하지 않는 프롬프트에는 설치된 확장 가운데 맞을 만한 것(그림, 발표 자료, Word 문서, 모션)과 "none"을 적은 짧은 메모가 붙을 수 있습니다. 디버깅 같은 핵심 스킬은 `lit` 없이는 권하지 않고, 걸리는 규칙이 없거나 맞는 확장이 설치되어 있지 않으면 아무것도 붙이지 않습니다. 슬래시 명령에는 아무것도 붙지 않습니다.

## 스킬 계획, 목표 파일, adhd 커서

- **스킬 계획.** 활성화 메모는 경로의 주 스킬로 시작합니다. 그냥 `lit <task>`이면 lit-loop이고, 워크플로 경로(`lit plan`, `lit review`, `start-work`)는 자기 주 스킬을 그대로 씁니다. 작업에 쓰인 말이 맞는 스킬은 모두 동반 스킬로 붙습니다(계통도, 영상, 발표 자료, 웹 페이지, 그림, 다이어그램, 설명서, crucible 점검). 동반 스킬이 8개를 넘거나 메모가 3,000바이트를 넘으면 잘라 내고, 잘라 낸 것마다 이름과 이유를 적습니다. 거절한 결과물(결과물 낱말 앞의 부정), 따옴표 안의 결과물, 묻기만 한 결과물은 빠집니다. 계획에 오른 스킬은 하나씩 한 번 정리됩니다. 첫 파일 수정 전의 `Skills: <id> use` 줄이 메모에 담긴 핵심 단계를 따른다고 밝히거나(핵심 단계를 담는 스킬은 debugging, refactor, review-work, litresearch, structural-search, lit-humanizer, lit-crucible 일곱 개입니다), 모델이 SKILL.md를 읽거나, `SKIP <id>: <reason>`을 씁니다. Stop이 셋 중 하나도 찾지 못하면 턴을 한 번 붙잡고 그 스킬을 말합니다. `use`는 그중 review-work만 빼고 모두 정리합니다. review-work의 레인은 스킬 자체가 필요하기 때문입니다. review-work와 옮겨 간 스킬(여기에는 핵심 단계가 없습니다)은 여전히 읽기나 SKIP 줄이 필요합니다. 옮겨 간 스킬은 설치된 사본을 읽어야 칩니다(스텁 읽기는 세지 않습니다). 계획은 그 턴 동안 가고, 턴이 질문으로 끝났으면 답하는 턴까지 이어집니다. start-work 실행에는 이 확인이 걸리지 않습니다. `.agents/skills/<id>`와 `~/.gemini/config/skills/<id>` 어디에도 없는 확장은 설치하는 줄과 함께 보입니다. `lit +a +b <task>`는 추측 대신 적은 이름을 적은 순서대로 씁니다. 스킬이 아닌 이름은 메모와 함께 빠집니다.
- **목표 파일.** `.litgravity/goal/consent.json`은 물어본 조건을 2시간 동안 들고 있고, `owner.json`은 `yes goal`(또는 `goal: native` 계획에 대한 `yes`)에 따라 LitGravity가 건 목표를 적어 둡니다. 질문에는 물어본 대화가 찍히고, 그 대화에서만 답할 수 있습니다. `go`는 `yes`와 똑같이 답하고(`yes goal`로는 읽지 않습니다), 작업 폴더 안쪽 폴더에서 물은 질문에도 답합니다. 시작이 거절되면 질문은 그대로 남고, 기다리는 질문이 없을 때 `go`는 아무것도 시작하지 않고 입력할 계획을 알려 줍니다. 같은 답이 그 계획으로 start-work도 시작하고, 시작이 거절되면 목표도 걸지 않습니다. 확인 명령을 목표로 만들 수 없는 계획은 `Approve plan and start work? (yes / no)`로 묻습니다. lit-plan과 실행 경로(lit-loop, litwork, lit-hijack)의 질문만 목표를 걸 수 있고, 읽기 전용 스킬은 절대 걸지 않습니다. `lit cancel`과 달성된 확인은 `owner.json`을 지웁니다. 새 대화는 7일이 지났거나 계획이 사라진 기록을 지우고 한 번 알려 줍니다.
- **adhd 커서.** `lit now`의 카드는 폴더마다 작은 파일 하나를 LitGravity 상태 폴더 아래(`adhd/<hash>.cursor.json`)에 둡니다. 카드를 그린 시각, 이미 본 완료, 보여 준 할 일이 들어 있습니다. 기본 카드만 커서를 옮깁니다. 망가진 커서는 처음 보는 것으로 읽습니다.

## 지금 상황 보기

`lit now`는 지금 이 대화가 어디까지 왔는지 알려 줍니다. 단계마다 어디까지 됐는지, 지금 무엇을 하고 있는지, 내가 할 일이 무엇인지 보여 주고, 할 일이 없으면 없다고 말합니다. 새 대화에서는 최근 대화들을 모은 카드가 나오고, `lit now 자세히`는 전체 보드를 보여 줍니다. `lit adhd`, `lit 지금`, `lit 현황`, `lit 어디까지`도 똑같습니다.

그냥 물어봐도 됩니다. "현재 상황은?"이나 "내가 뭐하면 돼?"가 메시지의 전부면 `lit` 없이도 같은 답이 나옵니다. "알기 쉽게", "영어로"처럼 언어나 형식을 뜻하는 말은 함께 써도 됩니다. 다른 말이 섞이면 보통 프롬프트로 처리하고, `lit now` 뒤에 할 일을 적으면 보통의 lit 작업이 됩니다.

읽기만 합니다. 돌아가던 작업은 답한 뒤에 이어지고, 답을 기다리던 질문이나 승인 목록도 그대로 남습니다. 이 일은 프롬프트 훅이 합니다. agy에서는 훅이 대화를 읽고 모델에게 쪽지를 덧붙일 수 있기 때문입니다. agy 플러그인은 스킬 말고 따로 명령을 만들 수 없어서 `/lit-now`는 없습니다.

새 대화의 카드는 대화, 계획, Git을 읽고 몇 줄로 답합니다. 마지막으로 본 뒤 달라진 것, 지금 할 일 하나, 입력할 말과 그 이유입니다. 끝났다는 말만으로는 끝난 것으로 치지 않고, 커밋이나 모두 체크된 계획만 셉니다. `lit now 자세히`는 최근 대화를 모두 담은 보드이고, 일하던 대화에서도 볼 수 있습니다. `--here`(이 폴더만), `--since 7d`, `--max 5`를 붙이면 언제나 카드가 나옵니다. 언어는 메시지에 쓴 말을 따르고(`lit now en`처럼), 단서가 없으면 agy가 답하던 언어로 나옵니다.

<table>
<tr><td valign="top"><img src="./assets/litgravity/showcase/adhd-verdict-ko.webp" width="860" alt="한국어 카드. 04:35 이후: 1개 끝남, 1개가 너를 기다림; 지금 할 일: payments-api 에서 질문에 답하기: Answer lit approve to publish the payments release, or lit deny… #6c712f; 입력: 없음 — payments-api에서 직접; 이유: 그 대화가 네 답을 기다림 · 안 하면: 그 대화가 계속 기다림; 읽음 1/1 세션." /><br /><b>lit now</b> · 한국어 카드<br /><code>lit 지금</code></td></tr>
<tr><td valign="top"><img src="./assets/litgravity/showcase/adhd-verdict-en.webp" width="860" alt="영어 카드. Since 04:35: 1 finished, 1 waiting on you; Do now: in payments-api: answer: Answer lit approve to publish the payments release, or lit deny… #6c712f; Type: nothing — answer in payments-api; Why: that conversation waits for your answer · If not: that conversation keeps waiting; Read 1/1 sessions." /><br /><b>lit now</b> · 영어 카드<br /><code>lit now en</code></td></tr>
</table>

## 확장

LitGravity는 agy용 LitFamily 코어이고, 그 자체로 완결되어 있습니다. 계획, 구현, 확인, 조사, 인계, `lit` 라우터가 모두 이 패키지에 들어 있습니다. 파일을 만드는 스킬(슬라이드, Word 문서, Excel 통합 문서, 다이어그램, 장치도, 그림, 화면, 영상, README 커버)은 저마다 엔진을 끌어오고 예전에는 패키지의 대부분을 차지했지만, 실제로는 대개 한두 개만 씁니다. 그래서 이제 이 스킬들은 LitFamily 확장으로 확장 선반인 wjgoarxiv-skills 저장소 한곳에 있고, 스킬마다 agy용 폴더가 있습니다.

아래 코어 스킬 33개는 모두 npm 패키지에 들어 있고, 확장 없이도 계획하고, 구현하고, 확인하고, 조사하고, 인계까지 합니다. 쓰는 확장을 LitGravity와 함께 설치하면 LitFamily를 온전히 쓸 수 있고, 나머지를 설치하지 않아도 코어에서 빠지는 것은 없습니다.

| 코어 스킬 | id |
|---|---|
| 루프와 목표 | `lit-loop`, `litgoal`, `litwork`, `autoresearch` |
| 아이디어와 계획 | `lit-plan`, `lit-brainstorm`, `ultra-brainstorm`, `deep-interview`, `lit-crucible`, `lit-hijack` |
| 구현 | `start-work`, `lit-code`, `debugging`, `refactor`, `lit-commit` |
| 검토와 정리 | `review-work`, `comment-checker`, `lit-burnoff`, `lit-burnoff-file` |
| 조사와 지식 | `litresearch`, `wikify`, `lit-comprehend`, `autoconference` |
| 팀 | `lit-team` |
| 글 | `lit-humanizer` |
| 이어가기와 안내 | `lit-handoff`, `lit-adhd`, `lit-init`, `rules` |
| 도구 | `structural-search`, `browser-drive`, `lsp`, `lsp-setup` |

| wjgoarxiv-skills의 묶음 | 확장 |
|---|---|
| `decks` | `lit-pptx` |
| `documents` | `lit-docx` |
| `sheets` | `lit-xlsx` |
| `figures` | `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization` |
| `design` | `frontend-ui-ux`, `visual-qa` |
| `video-covers` | `lit-typographic-motion`, `readme-studio` |
| `3dscenes` (3D 장면) | `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant` |

LitGravity는 옮겨 간 확장 10개마다 옛 이름으로 짧은 스텁을 남겨 두므로, `lit deck …`, `lit motion …`, `/litgravity:lit-pptx` 같은 요청은 여전히 쓸모 있는 곳에 닿습니다. 스텁은 설치된 사본이 있으면 턴을 그 사본에 넘깁니다. 아직 설치하지 않았으면 에이전트가 y/N을 한 번 묻고(기본값은 아니요), 분명한 yes가 오면 설치 명령을 직접 실행한 뒤 하던 요청을 이어 갑니다. no이면 아무것도 설치하지 않고 그 대화에서 다시 묻지 않습니다. 대화형 `install`이나 `update`의 끝에서도 같은 제안이 묶음 전체에 한 번 나오고, 거절은 기억되어 다음 업데이트는 조용하며, 터미널이 없으면 한 줄만 출력하고 묻지 않습니다. 3D 스킬 7개는 LitGravity에 있던 적이 없어 스텁도, `lit` 낱말도, 제안도 없고, 묶음 y/N, `extensions install --all`, `extensions install --family 3dscenes`로 설치합니다. 렌더에는 Blender가 필요하며 묶음은 그것을 설치하지 않습니다.

가장 쉬운 길은 LitGravity의 `extensions` 명령입니다. 무언가를 바꾸는 동사는 먼저 계획을 출력합니다. 터미널에서는 `install`, `update`, `remove`가 그다음 `Install now? [y/N]`을 묻고(Enter는 아니요), 터미널이 없거나 `--dry-run`, `--json`이면 계획만 출력하고 멈추며, `--yes`는 묻지 않고 실행합니다. 어느 쪽이든 어떤 폴더가 어디로 옮겨지는지 미리 읽어 볼 수 있습니다.

```bash
npx @litfamily/litgravity extensions install lit-pptx          # 계획 출력, 터미널이면 Install now? [y/N]
npx @litfamily/litgravity extensions install lit-pptx --yes    # 묻지 않고 실행 (--project: 이 워크스페이스에만)
```

| 동사 | 하는 일 |
|---|---|
| `install` | 옛 사본을 백업한 뒤 새 사본과 영수증을 넣습니다 |
| `list` | 확장마다 설치됨(영수증 포함), 설치 안 됨, 영수증 없음, 같은 이름 스킬에 가려짐을 보여 줍니다 |
| `update` | 원본을 새로 받아 파일이 바뀐 확장만 다시 설치합니다 |
| `remove` | 자기 사본을 백업으로 옮깁니다. 영수증 없는 폴더는 사용자 것이라 거절합니다 |
| `check` | 아무것도 바꾸지 않고, 중복·영수증 없는 사본·사라진 원본마다 고칠 한 줄을 출력합니다 |
| `prune-backups` | 백업과 크기를 보여 주고 `--yes`를 줄 때만 지웁니다 |

몇 가지 규칙 덕분에 이 명령은 안전하고 다루기 쉽습니다.

- **같은 이름 확인.** `install`은 복사하기 전에 agy가 읽는 모든 폴더를 살펴, 같은 이름의 스킬이 있으면 그 경로를 알려 주며 멈춥니다. 내 스킬은 절대 옮기지 않으며, `--allow-shadow`를 주면 경고만 하고 설치합니다.
- **백업.** 목적지에 이미 사본이 있으면 새 사본을 넣기 전에 통째로 `~/.gemini/extension-backups/` 아래 날짜 폴더로 옮깁니다.
- **원본.** wjgoarxiv-skills에서 agy 폴더만 얕게 받아 `~/.cache/litgravity/extensions-src`에 따로 두므로 직접 클론할 일이 없습니다. 이미 클론해 둔 저장소가 있으면 `--from <경로>`로 그것을 읽습니다.
- **여러 개 한 번에.** `--family <이름>`과 `--all`로 여러 개를 고릅니다. 자세한 내용은 `npx @litfamily/litgravity extensions help`에 있고, `doctor`도 `check`를 돌려 요약을 보여 줍니다.

새 대화를 열거나 `/skills reload`를 입력하면 스킬이 `/<id>`로 답합니다. 손으로 설치하는 네 줄과 워크스페이스 전용 줄, 사본을 업데이트하고 지우는 방법은 [확장을 손으로 설치하기](#확장을-손으로-설치하기)에 있습니다.

## 확장을 손으로 설치하기

앞에서 본 [`extensions` 명령](#확장)이 이 네 단계를 대신 해 줍니다.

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

옮겨 간 스킬 열 개는 고정 엔진(`office`, `diagram`, `readme`, `sciviz`, `motion`)을 함께 가져갔고, `litgravity runtime`과 렌더가 통과할 때까지 영상 턴을 붙잡던 훅도 같이 옮겨 갔습니다. wjgoarxiv-skills의 agy용 사본은 엔진 설치 스크립트와 엔진 캐시를 따로 갖고 있고 검사도 명령으로 실행하므로, LitGravity 내부에 기대지 않고 동작합니다.

## 지금 agy가 막아 두는 것, 자세히

아래는 실제 설치에서 확인한 agy 1.4.3의 사실입니다. LitGravity는 이 한계 안에서 동작하고, 중요한 곳에서는 그렇다고 말합니다.

- **쓰기 전에 막을 수 없습니다.** agy의 PreToolUse 훅은 보이는 모든 호출에 결정을 내려야 하고, 빈 답은 거부로 읽히며, `allow`는 사용자의 승인 확인을 건너뛰게 할 수 있습니다. 그래서 LitGravity는 파일 쓰기와 셸 명령이 일어나기 전에는 건드리지 않습니다. lit-plan 턴에서 `plans/` 밖이 바뀌면, 그 파일을 사용자에게 알리고 그대로 두라고 모델에게 직후에 요청하고, 부정이나 완곡 표현이 겹겹이 쌓인 글은 쓰인 뒤에 보고합니다. 유일한 사전 차단은 lit-plan 턴에서 쓰기가 가능한 하위 에이전트입니다.
- **헤드리스 실행은 물어볼 수 없습니다.** `agy -p` 실행이 명령을 실행하거나 파일을 쓸 수 있는지는 계정의 agy 권한 설정에 달려 있습니다(1.4.3에서는 기본으로 둘 다 거부되었고, 1.5.20에서는 관리자의 설정에서 둘 다 실행되었습니다). 거부되면 그 거부가 실행을 빈 답으로 끝냅니다(JSON의 `denied_actions`에 나옵니다). 작업 공간 안의 `read_file`은 동작합니다. 스킬은 먼저 읽고, 필요한 권한을 적어 `BLOCKED`로 보고합니다. 스크립트로 쓰려면 agy 설정에 허용 규칙을 넣거나 `--dangerously-skip-permissions`를 쓰되, 위험은 직접 감수해야 합니다. 헤드리스 실행이 스킬 파일을 읽어야 한다면 프로젝트 범위 설치(`--scope project`)를 쓰세요. 같은 확인에서, 실제 경로가 작업 공간 밖에 있는 플러그인은 `read_file`이 거부되었습니다.
- **이미지 보기.** agy의 모델은 `read_file`로 PNG를 봅니다. 시각 스킬의 모든 확인 단계가 이것에 기대고 있으며, 프롬프트에 한 번도 나오지 않은 단어만 담긴 그림으로 확인했습니다.
- **Starter Quota.** 모델 호출은 모두 계정 할당량에서 차감됩니다. 그래서 테스트와 확인은 비용이 들지 않는 `agy plugin validate`와 `/hooks`, `/skills`, `/agents`를 쓰고, LitGravity를 만드는 동안 실제 호출은 몇 번에 그쳤습니다.
- **압축 이벤트도, 슬래시 명령 폴더도, 플러그인의 MCP 서버도 아직 없습니다.** `lit-handoff`가 `.litgravity/handoff/latest.md`를 쓰고 새 대화가 그곳을 안내받습니다. 명령 역할은 스킬이 합니다(`/litgravity:<스킬-id>`). `wikify`는 스킬 안의 스크립트 하위 명령으로 돌아갑니다.
- **lsp 도구가 없습니다.** `lsp`와 `lsp-setup` 스킬은 언어별 검사기를 명령줄에서 돌립니다.
- **`/goal`과 `run_workflow` (1.5.10).** agy의 `/goal`은 대화형 프롬프트에만 있고, 훅은 슬래시 명령을 칠 수 없습니다. 그래서 걸린 계획 목표는 LitGravity의 Stop 훅이 턴이 끝날 때마다(최대 7초) 확인하고, 답장은 붙여 넣을 `/goal <cond>` 한 줄을 줍니다. `run_workflow`는 에이전트를 부르는 Python 스크립트를 돌립니다(`agent`, `parallel`, `pipeline`, 에이전트마다 모델 등급, 따로 떨어진 복제본을 쓰는 `workspace="branch"`). `ultra-brainstorm`과 `lit team`이 이것을 쓰고, 워크플로 에이전트는 사용자에게 아무것도 묻지 못합니다.

## 그림에 대하여

이 문서의 터미널 그림은 모두 LitGravity가 직접 낸 출력을 임시 프로젝트에서 갈무리한 것입니다. 상태 카드, 설치기, 훅, lit-adhd 수집기가 그 출력입니다. 실제 agy 세션을 녹화한 그림은 없습니다. 상태 카드는 기록된 상태 파일로 그렸고, 설치기는 이 저장소의 agy 테스트 대역으로 돌렸습니다.

커버는 그려서 움직인 브랜드 그림이라 실제 agy 세션을 녹화한 장면은 들어 있지 않습니다. 시스템에서 동작 줄이기를 켜 두었다면 정지 프레임이 대신 보입니다.
