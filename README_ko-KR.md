<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/cover-motion-still.webp" /><source media="(prefers-reduced-motion: no-preference)" srcset="./docs/assets/cover-motion.webp" /><img src="./docs/assets/cover.webp" width="100%" alt="LitFamily 커버: 노을빛 터미널 화면입니다. LitGravity의 모서리가 둥근 상태 카드가 단계 지도, 계획 게이지, 스킬 알약, 컨텍스트와 쿼터 게이지와 함께 화면을 두르고, 가운데는 픽셀 글자 LITFAMILY와 줄무늬 해가 채우며 일곱 제품 이름 줄에서 LITGRAVITY가 켜지고, 아래에서는 agy 프롬프트에 요청이 입력됩니다." /></picture></p>

<h1 align="center">LitGravity</h1>
<p align="center"><strong>Keep the work lit.</strong></p>

<p align="center">LitGravity는 Google의 Antigravity CLI(<code>agy</code>)에 붙이는 추가 기능입니다. agy가 "다 됐어요"라고 말하기 전에 자기 작업을 직접 확인하게 하고, 다음 세션이 이어서 시작할 수 있도록 기록을 남기게 합니다.</p>

<p align="center">
<a href="https://www.npmjs.com/package/@litfamily/litgravity"><img src="https://img.shields.io/npm/v/@litfamily/litgravity?color=FF6337&amp;label=npm" alt="npm 버전" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litgravity"><img src="https://img.shields.io/npm/dm/@litfamily/litgravity?color=D7F75B" alt="월간 npm 다운로드" /></a>
<a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT 라이선스" /></a>
<a href="https://github.com/wjgoarxiv/litgravity/stargazers"><img src="https://img.shields.io/github/stars/wjgoarxiv/litgravity?style=flat" alt="GitHub 스타" /></a>
</p>

agy에게 기능을 하나 부탁하면 코드를 쓰고 끝났다고 말합니다. 그런데 다음 날 보니 테스트는 한 번도 돌지 않았습니다. 새 대화를 열면 프로젝트 설명을 처음부터 다시 해야 합니다.

LitGravity를 쓰면 같은 요청 앞에 `lit`만 붙이면 됩니다. agy는 먼저 이 작업에서 "끝났다"가 무슨 뜻인지 적고, 실패하는 테스트를 추가해 통과시킨 뒤, 무엇을 확인했고 무엇을 확인하지 못했는지 알려 줍니다. 작업을 멈출 때 `lit handoff`라고 치면 agy가 기록을 남기고, 다음 대화가 그 기록을 찾아 이어서 합니다.

<p align="center"><a href="#설치"><img src="./docs/assets/readme/icon-book.svg" width="16" alt="" /> 설치</a> &nbsp; <a href="#데모"><img src="./docs/assets/readme/icon-play.svg" width="16" alt="" /> 데모</a> &nbsp; <a href="#안전과-제거"><img src="./docs/assets/readme/icon-shield.svg" width="16" alt="" /> 업데이트·제거</a> &nbsp; <a href="#빠른-시작">빠른 시작</a> &nbsp; <a href="#볼-수-있는-것">볼 수 있는 것</a> &nbsp; <a href="#들어-있는-것">들어 있는 것</a> &nbsp; <a href="#지금-agy가-막아-두는-것">agy의 한계</a> &nbsp; <a href="./README.md">English</a></p>

## 두 가지 사용법

**간단하게.** 평소처럼 요청을 쓰고 맨 앞에 `lit`을 붙입니다. `로그인 버튼 고쳐줘 lit`처럼 맨 끝에 붙여도 똑같이 알아듣습니다.

```text
lit src/dates.js의 날짜 파싱 버그 고쳐줘
```

agy가 목표를 정하고, 실패하는 테스트를 쓰고, 버그를 고치고, 결과를 확인한 뒤 확인한 내용을 알려 줍니다. 프로젝트에 테스트 명령이 있고 요청이 무언가를 바꾸는 일이면 첫 답장 끝에 요청 문장으로 만든 목표 질문이 하나 붙고, `yes`라고 답하면 agy에 붙여 넣을 `/goal` 한 줄을 줍니다. 읽기만 하는 요청(설명, 검토, 조사, 계획)에는 목표 질문이 붙지 않습니다. 대부분의 작업은 이것으로 충분합니다.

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

설치는 한 줄입니다. 그다음 프로젝트에서 agy를 여세요(자세한 내용은 [설치](#설치), 처음 써 보는 과정은 [빠른 시작](#빠른-시작)에 있습니다).

```bash
npx @litfamily/litgravity@latest install
```

## 데모

agy에서 요청 하나가 지나가는 모습입니다. 상태 표시줄은 LitGravity가 직접 그립니다. 경로를 말하고 루프 지도를 그리며, 에이전트가 무언가 물으면 호박색으로 바뀌고, 루프가 증거 파일을 쓸 때마다 한 칸씩 체크합니다. agy는 이벤트에서만 다시 그리므로 카드와 노을은 이벤트 사이에 멈춰 있고 위의 세션만 움직입니다.

<!-- demo-gif --><p align="center"><img src="./docs/assets/litgravity/demo-ignition-ko.webp" width="960" alt="LitGravity를 쓰는 agy 세션의 무음 반복 영상입니다. 프롬프트 &quot;lit add a --shout flag that prints the greeting in capitals, with a test&quot;를 보내면 상태 카드가 lit-loop IGNITED를 말하고 PIN에서 RECORD까지의 지도를 그립니다. 에이전트가 질문하면 카드가 호박색 YOUR TURN으로 바뀌고, 루프가 증거 파일을 쓸 때마다 한 칸씩 PIN ✓에서 REVIEW ✓까지 체크되며 DONE 라벨이 20초 동안 뜹니다. agy는 이벤트에서만 다시 그리므로 카드와 노을은 그 사이에 멈춰 있습니다." /></p>

<p align="center"><sub>상태 카드는 LitGravity가 직접 만든 출력이고, 그 주변의 agy 화면은 다시 그린 것입니다. 마지막 장면은 20초 뒤입니다.</sub></p>

## 빠른 시작

1. [LitGravity를 설치](#설치)한 뒤 프로젝트에서 agy를 엽니다. `/skills`로 LitGravity 스킬을, `/hooks`로 플러그인의 훅을 볼 수 있습니다.
2. 프롬프트를 `lit`으로 시작하거나 `lit`으로 끝냅니다. 맨 앞의 `lit` 뒤에 오는 단어가 경로를 고르며, 아래 표에 정리했습니다.
3. 계획을 승인한 뒤 `lit start plans/<slug>.md`를 실행하면 계획의 행을 하나씩 테스트와 함께 만들어 갑니다.
4. 멈추기 전에 `lit handoff`. 다음에는 `lit adhd`가 지금 할 일 하나를 알려 줍니다.

```text
입력      lit plan a tiny todo app
동작      plan 스킬을 읽고 저장소를 살핀 뒤, 작업 순서와 확인 기준을 plans/todo-app.md에 씀
마무리    "계획을 저장했습니다. 괜찮으면 `lit start plans/todo-app.md`를 실행하세요."
```

| 입력 | 일어나는 일 |
|---|---|
| `lit` | 기본 루프가 돌거나, `lit start`로 시작해 둔 계획을 이어받습니다 |
| 경로가 이미 켜진 상태에서 다시 `lit` | 짧은 "이어 갑니다" 메모만 갑니다 |
| `lit plan`, `lit review`, `lit research`, `lit debug`, `lit handoff`, `lit adhd`, `lit brainstorm`, `lit team`, `lit humanize` | 그 경로를 고릅니다 |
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

## 볼 수 있는 것

LitGravity만으로는 덱이나 도면을 만들지 않습니다. LitGravity가 바꾸는 것은 agy가 일하는 동안 보여 주는 화면과, 돌아왔을 때 찾게 되는 것입니다. 아래 네 부분의 그림은 모두 LitGravity가 직접 낸 출력을 임시 프로젝트에서 갈무리한 것입니다. 상태 카드, 설치기, 훅, lit-adhd 수집기가 그 출력입니다. 실제 agy 세션을 녹화한 그림은 없습니다. 상태 카드는 기록된 상태 파일로 그렸고, 설치기는 이 저장소의 agy 테스트 대역으로 돌렸습니다.

### 실행 지켜보기

상태 카드는 선택해서 켜는 상태 표시줄입니다(`install --status-line`). 경로 이름을 보여 주고, 루프의 단계를 PIN에서 RECORD까지 그리며, 목표의 기준을 세고 다음 기준을 알려 줍니다. 쓰고 있는 도구를 보여 주고, 아래쪽 가장자리에 컨텍스트와 쿼터를 둡니다. 빈 칸의 노을은 시계를 따라 움직이므로 agy가 다시 그릴 때마다 움직이고, 다시 그리지 않으면 멈춰 있습니다.

<table>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/card-work.webp" width="860" alt="몇 초 간격으로 세 번 다시 그린 상태 카드를 위아래로 쌓은 그림. lit-loop이 GREEN이고 PIN과 RED에 체크가 있으며, 기준 1/2와 다음 기준이 적혀 있고, run_command가 쓰이는 중이며, 스킬 lit-loop와 review-work, 컨텍스트 42%, 쿼터 28%, 브랜치 main이 보입니다. 바다의 반짝임과 별은 다시 그릴 때마다 다르고 해는 그대로입니다." /><br /><b>상태 카드</b> · 한 가지 상태, 시계가 다른 세 순간</td></tr>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/card-lanes.webp" width="860" alt="도우미 레인 세 개 lit-executor, qa-runner, lit-verifier가 모두 실행 중이고 그중 둘은 단계 수가 적혀 있는 상태 카드. 위쪽은 GREEN 단계의 lit-loop입니다." /><br /><b>상태 카드</b> · 도우미 레인 세 개</td></tr>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/card-states.webp" width="860" alt="상태 카드 두 장을 위아래로 쌓은 그림. 위쪽은 호박색이고 모서리에 YOUR TURN이 있으며 기다리는 질문과 기준 1/2가 보입니다. 아래쪽은 PIN, RED, GREEN, VERIFY, REVIEW, RECORD가 모두 체크되어 있고 모서리에 DONE이 있습니다." /><br /><b>YOUR TURN과 DONE</b> · 당신에게 물었을 때, 그리고 모든 단계에 체크가 들어갔을 때</td></tr>
</table>

### 설치와 확인

`npx @litfamily/litgravity@latest install`은 LIT 마크로 시작해 쓸 위치를 모두 보여 준 뒤, 한 번에 질문 하나씩 묻고 기본값은 No입니다. `doctor`는 확인마다 한 줄을 출력합니다. 아래 두 그림은 이 저장소의 agy 테스트 대역으로 갈무리했으므로, 그림 속 agy 버전과 검증 결과는 그 대역이 낸 값입니다.

<table>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/install-plan.webp" width="860" alt="신스웨이브 LIT 마크, 호스트·범위·플러그인 폴더·에이전트 파일·영수증·검증·승인을 나열한 설치 계획, 그리고 Yes와 No(기본값)가 있는 첫 질문." /><br /><b>install</b> · 계획을 보여 주고 질문 하나</td></tr>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/install-done.webp" width="860" alt="설치기의 마지막 카드. 무엇을 설치하고 확인했는지, 저장된 설정, 그다음에 실행할 명령이 차례로 적혀 있습니다." /><br /><b>install</b> · 무엇을 썼고 다음에 무엇을 할지</td></tr>
</table>

### 자리를 비운 사이 실행시켜 두기

계획된 실행(`lit plan`, 그다음 `yes`) 중에는 에이전트가 당신 없이 계속 가고, 기본값에서는 아무에게도 아무것도 묻지 않습니다. 1번 행을 시작하기 전에 LitGravity가 작업 공간 파일의 복원 지점을 저장합니다. 그다음 모델이 로컬 단계를 모두 스스로 실행하고, 되돌릴 수 없거나 기기 밖으로 나가는 소수의 단계(push, 태그, 배포, 버전 올리기 등)만 따로 둡니다. 실행이 할 수 있는 일을 마치면 보고서 하나가 한 일, 남은 일과 그 이유, 따로 둔 단계, 파일을 되돌리는 명령 한 줄을 알려 줍니다.

그런 단계를 직접 정하고 싶으면 `npx @litfamily/litgravity config autonomy ask`로 묻는 형태로 바꿉니다. 그러면 실행이 그런 단계를 하나씩 보류하고, 훅이 적어 두고, 보류한 단계를 모두 전체 명령과 그것을 처리하는 답과 함께 한 목록으로 보여 줍니다. 아래 그림 둘은 묻는 형태이고, 셋째는 터치 없는 종료 보고서입니다. (agy에는 사람에게 글을 그려 주는 훅이 없어서 이 메시지는 모델에게 가고, 모델이 목록을 되풀이해 알려 줍니다.)

<table>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/run-park.webp" width="860" alt="모델에게 전달되는 훅 메시지 하나. 계획의 3번 행이 아직 열려 있는 동안 보류한 단계를 적어 두었다고 알려 줍니다." /><br /><b>start-work</b> · 행이 열려 있는 동안 적어 둔 보류 단계</td></tr>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/run-end.webp" width="860" alt="차례로 나온 훅 메시지 둘. 기다리는 행, 보류한 단계 넷, 답 lit approve x, lit deny, lit skip-row, lit pause가 든 실행 끝 목록과, 모든 행에 체크가 들어가고 node ok.mjs가 통과해 계획이 끝났다는 마지막 줄입니다." /><br /><b>start-work</b> · 마지막 목록, 그리고 닫는 줄</td></tr>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/run-end-report.webp" width="860" alt="터치 없는 종료 보고서. 계획은 4행 중 3행이 끝나고 4행은 BLOCKED로 남으며, 건너뛴 단계 둘(git push와 npm publish, 둘 다 실행되지 않음)이 거부 규칙과 함께 적히고, restore.mjs 명령이 든 복원 지점 줄과 아무것도 답을 기다리지 않는다는 마지막 줄이 붙습니다." /><br /><b>start-work</b> · 터치 없는 종료 보고서, 기다리는 것 없음</td></tr>
</table>

### 쉬고 돌아왔을 때

`lit adhd`는 대화, 계획, Git을 읽고 몇 줄로 답합니다. 마지막으로 본 뒤 달라진 것, 지금 할 일 하나, 입력할 말과 그 이유입니다. 기본은 한국어이고, `lit adhd en`처럼 부탁하면 영어로 답합니다.

<table>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/adhd-verdict-ko.webp" width="860" alt="한국어로 쓴 lit adhd 판정 카드. 04:35 이후: 1개 끝남, 1개가 너를 기다림; 지금 할 일: payments-api 에서 질문에 답하기: Answer lit approve to publish the payments release, or lit deny… #6c712f; 입력: 없음 — payments-api에서 직접; 이유: 그 대화가 네 답을 기다림 · 안 하면: 그 대화가 계속 기다림; 읽음 1/1 세션." /><br /><b>lit-adhd</b> · 한국어 판정 카드, 기본값<br /><code>lit adhd</code></td></tr>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/adhd-verdict-en.webp" width="860" alt="영어로 쓴 lit adhd en 판정 카드. Since 04:35: 1 finished, 1 waiting on you; Do now: in payments-api: answer: Answer lit approve to publish the payments release, or lit deny… #6c712f; Type: nothing — answer in payments-api; Why: that conversation waits for your answer · If not: that conversation keeps waiting; Read 1/1 sessions." /><br /><b>lit-adhd</b> · 영어 판정 카드<br /><code>lit adhd en</code></td></tr>
</table>

이 모든 것을 LitGravity 하나만으로 얻습니다. 덱, Word 보고서, 그림, 도면, 영상은 LitFamily 확장에서 옵니다. 아래 네 파일은 확장 묶음(wjgoarxiv-skills)으로 만든 파일입니다. 이 묶음은 LitGravity와 따로 설치하며, 더하는 방법은 [확장](#확장)에 있습니다.

<table>
<tr>
<td width="25%" valign="top"><img src="./docs/assets/litgravity/showcase/deck-themes.webp" width="210" alt="물류 플랫폼을 다룬 같은 한국어 덱을 네 가지 톤으로 그린 그림. 호박색 연도가 있는 어두운 표지, KPI 네 개가 있는 남색 표지, 크림 바탕의 코발트 표지, 청록 표지가 있고, 각 표지 아래에 월별 화물 막대 차트와 요점 두 줄, 데이터 표가 있는 차트 슬라이드가 있습니다." /><br /><code>lit-pptx</code></td>
<td width="25%" valign="top"><img src="./docs/assets/litgravity/showcase/pid-dosing-skid.webp" width="210" alt="차아염소산나트륨 주입 스키드의 P&amp;ID. 레벨 전송기와 경보가 달린 저장 탱크 TK-101, 필터와 체크 밸브 뒤의 주·예비 정량 펌프 P-101A와 P-101B, 탱크로 돌아가는 안전 밸브 PSV-101, 펌프로 신호를 보내는 FE-101·FT-101·FIC-101 유량 루프, 범례, 노트, 표제란이 있습니다." /><br /><code>lit-schematic</code></td>
<td width="25%" valign="top"><img src="./docs/assets/litgravity/showcase/schematics.webp" width="210" alt="두 그림. 구리 튜브 다발과 배플, 새들 받침이 보이는 셸앤튜브 열교환기 등각 절단도에 부품 이름이 달려 있고, 옆에는 논문용 두 패널 흡착 장치 그림이 있습니다. a는 가스 실린더, 질량 유량 조절기, 오븐 안의 컬럼, 질량 분석기의 흐름도, b는 흡착층과 열전대가 있는 컬럼입니다." /><br /><code>lit-schematic</code></td>
<td width="25%" valign="top"><img src="./docs/assets/litgravity/showcase/motion-film.webp" width="210" alt="어두운 한 가지 스타일로 된 12초 영상의 네 장면. 작게 시작해서 끝까지 옆에 그려지는 고리, One clock for every frame 옆의 막대 차트, 한 화면에 한 가지 생각 옆의 점을 잇는 선, Same house, every film 위의 청록과 호박색 타일." /><br /><code>lit-typographic-motion</code></td>
</tr>
</table>

## 설치

Node.js 20 이상과, 한 번 로그인해 둔 Antigravity CLI가 필요합니다. 아무 폴더에서 실행하세요. 깨진 곳이 없으면 확인 명령의 마지막 줄이 `LitGravity: ready`입니다.

```bash
npx @litfamily/litgravity@latest install
npx @litfamily/litgravity@latest doctor
```

나중에 업데이트할 때는 `npx @litfamily/litgravity@latest update`를 실행합니다. 매번 npm 레지스트리에 물어 찾은 버전을 알려 주고, 자기보다 오래된 사본을 다시 설치하지 않으며, PATH의 `litgravity`와 설치된 플러그인이 맞는지 한 줄로 말하고 끝납니다. 수명 주기 명령은 모두 [안전과 제거](#안전과-제거)에 있습니다. 코딩 에이전트에게 설치를 맡기려면 [참고 문서](./docs/reference_ko-KR.md#코딩-에이전트에게-설치-맡기기)의 프롬프트를 붙여 넣으세요.

설치기는 먼저 쓸 위치를 모두 보여 주고, 복사 전후에 `agy plugin validate`로 플러그인을 검증합니다. agy는 플러그인의 훅, 스킬, 에이전트를 신뢰 단계 없이 불러오므로 따로 승인할 것이 없습니다. 기본값은 플러그인을 `~/.gemini/config/plugins/litgravity`에 복사하는 것이라 모든 프로젝트에서 LitGravity를 쓸 수 있습니다.

agy에는 플러그인 마켓플레이스가 없습니다. 설치기가 유일한 경로입니다. 플러그인을 손으로 한 벌 더 복사하지 마세요. 두 벌이면 훅이 두 번 불러와지고, `doctor`가 그 사실을 알려 줍니다.

`npm install -g @litfamily/litgravity`는 agy에 아무것도 쓰지 않습니다. 설정도, 플러그인 등록도, 상태 표시줄도 없습니다. 설치 스크립트는 `npx @litfamily/litgravity@latest install` 한 줄만 출력하고, 새 npm은 그 줄을 숨길 수 있으므로 설치 줄은 직접 실행하세요.

`litgravity path`는 설치된 플러그인 폴더를 보여 줍니다. `litgravity run -- <agy 인자>`는 설치 뒤에 agy를 시작하고, `--dry-run`은 명령만 보여 준 뒤 아무것도 시작하지 않습니다.

### 앱과 원격 제어

LitGravity는 agy용 플러그인 하나이고 별도의 앱 판은 없습니다. agy remote-control(웹, 모바일)과 Antigravity 편집기에서 이 복사본이 동작하는지는 확인하지 않았으므로, 동작한다고 적지 않습니다. 옵션은 터미널에서 `npx @litfamily/litgravity config`로 바꿉니다. `config look still`은 상태 카드를 멈춘 채 두고 `config look off`는 한 줄만 보여 주며, 둘 다 agy 테마를 쓰지 않습니다. 아직 확인하지 않은 것: 웹, 휴대폰, 편집기에서 연 대화가 플러그인의 훅을 불러오는지입니다.

| 옵션 | 하는 일 |
|---|---|
| `--scope project` | 한 프로젝트의 `./.agents/plugins/litgravity`에만 복사합니다 |
| `--dry-run` | 미리 보기만 하고 아무것도 쓰지 않습니다 |
| `--yes` | 터미널 없는 셸(에이전트, CI)은 미리 보기만 하는데, 이때도 설치합니다 |
| `--no-agent-file` | 전역 규칙 파일을 한 번만 건너뜁니다 |
| `--status-line` | 백업 뒤 agy 사용자 설정에 선택형 상태 표시줄을 더합니다 |
| `--round` | 아이콘 글꼴이 하나도 없을 때 둥근 끝에 쓸 글꼴 하나를 더합니다([자세히](./docs/reference_ko-KR.md#상태-표시줄)) |
| `--glyphs round` | 알약과 게이지의 둥근 끝을 저장합니다(`square`, `auto`도 됩니다) |
| `--permission-mode safe\|balanced\|yolo` | agy 권한에 대해 LitGravity가 알려 주는 내용을 저장합니다(`--yolo`는 `yolo`의 줄임). agy 권한 규칙은 쓰지 않고, 다시 설치해도 고른 값이 남습니다 |
| `--agent` | 코딩 에이전트용 설치 안내만 출력합니다 |

사용자 범위 설치는 `~/.gemini/config/rules/litgravity.md`에 LitGravity 전용 규칙 파일 하나를 남깁니다. agy가 매 세션 시작에 그 폴더를 읽기 때문입니다. 규칙은 일부러 짧게(lit 호출어, 계획과 핸드오프의 위치, 릴리스 동결) 두어서 어떤 스킬이 뜨기 전에 기본 규칙이 서도록 합니다. 대화형 설치는 먼저 묻고 No라고 답하면 규칙을 끈 채로 저장하며, `--yes`는 규칙을 더합니다. 나중에 끄거나 프로젝트 블록을 넣는 명령은 [수명 주기 표](#안전과-제거)에 있습니다.

`doctor`는 설치된 사본, 검증 결과, 훅 이벤트 6개와 각 훅 스크립트의 실행 확인, 전역 규칙 파일, 스킬과 에이전트 전체, 확장과 그 설치 명령, 남아 있는 옛 엔진 캐시나 잘못 놓인 보관 사본, 스킬이 부르는 호스트 프로그램을 보여 줍니다.

`install`, `doctor`, `help`는 맨 위에 신스웨이브 LIT 마크를 터미널 폭에 맞춰 그립니다. 256색이 안 되는 터미널(`NO_COLOR`, `TERM=dumb`, 16색 터미널)에서는 같은 그림을 색 없이 그립니다. 파이프, CI 로그, 에이전트의 도구 호출, 24칸보다 좁은 터미널에서는 `LIT · antigravity` 한 줄로 줄어들고, `install`과 `doctor`는 코딩 에이전트에게 안내 명령을 알려 주는 한 줄을 더합니다.

40칸 12줄 이상인 터미널 창에서는 `install`과 `uninstall`이 LIT 마크 아래에 계획, 질문, 진행 단계, 결과를 카드로 보여 줍니다. 질문 카드는 몇 번째 질문인지(`LIT 1/2`) 알려 주고, 예라고 하면 무엇을 하고 아니요라고 하면 무엇을 그대로 두는지 한 문장으로 말하며, 기본값인 No를 표시합니다. `y`나 `n`을 누르면 바로 답이 되고, 화살표 키나 Tab으로 옮긴 뒤 Enter를 눌러도 됩니다. Esc는 아무 답도 하지 않고, Ctrl+C는 설치를 멈춥니다. 답은 한 줄로 접히고, 설치 단계는 카드 하나에서 차례로 체크되며, 마지막 카드가 설치한 것, 설정, 다음 할 일을 알려 줍니다. 버튼과 알약은 [상태 표시줄](./docs/reference_ko-KR.md#상태-표시줄)이 둥근 곳에서 똑같이 둥급니다. `NO_COLOR`를 설정하면 색 없는 카드가, UTF-8이 아닌 로캘에서는 ASCII 카드가 나옵니다. `--yes`, `--dry-run`, `TERM=dumb`, `LITGRAVITY_AGENT_FILE`을 쓰거나 파이프, CI에서 실행하면 같은 내용이 일반 텍스트로 나옵니다.

설치기는 프로젝트 바깥 몇 군데에 파일을 쓰고, 그 위치는 아래 그림에 있습니다. 목적지가 심볼릭 링크이거나, 다른 데서 온 폴더이거나, 직접 고친 사본이면 `No files written.`을 남기고 멈춥니다. 문제가 없으면 플러그인을 복사하고 규칙 파일과 작은 영수증을 씁니다. LitGravity가 디스크에 남기는 나머지는 대화가 나중에 쓰고, 설치한 확장은 설치기가 바꾸지 않습니다(확장 폴더는 `extensions check`에 보여 줄 것이 있는지 한 번 읽기만 합니다).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/litgravity/diagrams/install-map.ko.dark.png">
    <img src="./docs/assets/litgravity/diagrams/install-map.ko.light.png" width="900" alt="litgravity install의 흐름도. 계획을 출력한 뒤 목적지 상태를 확인한다. 심볼릭 링크, 남의 것, 수정본이면 No files written.을 남기고 멈추며, 수정본에는 saved/로 옮기는 명령을 안내한다. 새것이거나 LitGravity 사본이면 agy plugin validate로 검증하고, 플러그인을 ~/.gemini/config/plugins/litgravity(프로젝트 범위는 ./.agents/plugins/litgravity)에 복사한 뒤 다시 검증한다. 마지막 단계는 전역 규칙 파일 ~/.gemini/config/rules/litgravity.md를 쓰고, ~/.local/share/litgravity/ 아래에 receipt.json, backups/, saved/를 두고, --status-line일 때만 ~/.gemini/antigravity-cli/settings.json을 바꾼다. 아래 두 띠: 대화가 나중에 쓰는 곳(~/.local/state/litgravity/, plans/, ledger·handoff·goals가 든 .litgravity/)과 설치기가 건드리지 않는 곳(직접 복사한 확장 ~/.gemini/config/skills/<id>, agy 자격 증명 파일).">
  </picture>
</p>

<p align="center"><img src="./docs/assets/litgravity/install-doctor.webp" width="960" alt="터미널 갈무리. 설치 명령은 Status: Ready로 끝나고, doctor 명령의 뒷부분은 엔진 확인들(handoff, wikify, checker inventory, browser tiers)이 통과하고 상태 줄 INFO 줄이 이어진 뒤 LitGravity: ready로 끝납니다." /></p>

## 들어 있는 것

모든 lit 턴은 아래 부품으로 같은 순서를 따릅니다. 큰 변경은 첫 편집 전에 계획으로 적고, 작업은 한 대화보다 오래 남는 목표 기록 아래에서 행마다 테스트와 함께 만들며, 합치기 전에는 두 번째 눈이 검토합니다. 조사는 출처를 밝히고, 문서와 글은 깔끔하게 읽히며, 턴은 다음 대화가 읽을 인계 메모로 끝납니다.

| 부분 | 내용 | 역할 |
|---|---|---|
| 스킬 43개 | 참고 문서와 스크립트를 담은 agy 스킬 33개와 확장의 스텁 10개 | 계획, 구현, 확인, 조사, 작성, 인계 |
| 에이전트 11개 | agy가 타입 이름으로 시작하는 하위 에이전트 | 계획, 실행, 검증, 검토, 한국어 글 |
| 훅 6개 | 세션 시작, 매 턴, 매 도구 호출, 종료 게이트에서 실행 | `lit` 라우팅, 미완 턴 붙잡기, 도구 ledger 기록 |

agy는 `SKILL.md`의 앞 24,000바이트만 불러오므로, 필요할 때 읽는 스킬 33개는 참고 문서, 스크립트, 템플릿을 자기 폴더에 두고 긴 내용은 `references/`에 넣어 스킬이 열 파일을 알려 줍니다. 스킬 묶음은 루프와 목표, 아이디어와 계획, 구현, 검토와 정리, 조사와 지식, 팀, 글, 이어가기와 안내, 도구이고, 옮겨 간 묶음의 스텁 10개가 더해집니다([확장](#확장) 참고).

- **호스트 프로그램.** 스킬은 이미 설치된 Python 3, 브라우저 작업용 Chrome 또는 Chromium, ast-grep, ripgrep, `lsp`가 돌리는 언어별 검사기를 부릅니다. 빠진 것과 설치 명령은 `doctor`가 알려 주며, LitGravity는 소프트웨어를 전역으로 설치하지 않습니다.
- **에이전트.** agy가 `invoke_subagent`로 타입 이름을 지정해 시작합니다. lit-planner, lit-executor, lit-verifier, qa-runner, quality-reviewer, librarian-researcher, 그리고 한국어 글 에이전트 5개(korean-style-analyzer, korean-prose-editor, meaning-preservation-auditor, native-flow-reviewer, polish-orchestrator)입니다. 검토용 에이전트와 한국어 에이전트는 읽기와 검색 도구만 받습니다.
- **모델.** `npx @litfamily/litgravity models`는 agy가 제공하는 모델과 추론 강도를 agy에서 직접 읽어 보여 줍니다. Google이 나중에 모델을 추가하면 LitGravity를 업데이트하지 않아도 목록에 나타납니다.

<details>
<summary>훅 이벤트 6개</summary>

- SessionStart는 새 대화가 시작될 때 한 번, LitGravity 경로 목록과 가장 최근 인계 메모(6,000자까지), 고른 출력 스타일, 아직 열린 행이 있는 가장 최근 계획, 업데이트 알림을 알려 줍니다. 업데이트 알림과 `lit adhd` 안내는 프로젝트마다 한 번만 나옵니다(`.litgravity/shown/notices.jsonl`).
- Stop 훅은 lit 경로가 한 번이라도 지나간 대화의 턴이 끝날 때마다 `.litgravity/handoff/auto.md`를 저장합니다. 마지막 요청, 다음 계획 행, 열려 있는 목표 기준, 마지막 답의 끝부분이 담깁니다. agy에 없는 압축 이벤트를 대신하는 장치이고, 플러그인이 압축을 시작할 수는 없으므로 저장해도 대화가 짧아지지는 않습니다. 첫 저장 뒤 첫 턴에 LitGravity가 모델에게 한 줄을 사용자에게 알리라고 요청합니다(대화마다 한 번): `Handoff saved (.litgravity/handoff/auto.md). agy lets no plugin compact a conversation, so this one's context is unchanged; start a new conversation in this folder when it gets long and it opens with that note.` start-work 실행이나 목표가 열려 있으면 한 문장이 더 붙습니다: `LitGravity keeps the open run going in this conversation; agy lets no plugin type a prompt, so a new conversation picks it up only after you ask.` 말하는 쪽은 모델이므로 보장은 아니고 권고입니다. 실행을 이어 가게 하는 start-work와 목표의 Stop 보류는 끝에 `If earlier steps are out of view, read .litgravity/handoff/auto.md first.`를 붙입니다. agy가 맥락을 언제 줄였는지 훅이 알 수 없기 때문입니다. `litgravity doctor`의 `auto handoff` 행도 같은 한계를 적습니다. `LITGRAVITY_AUTO_HANDOFF=0`이면 저장, 전체 메모 전달, 이 한 줄이 모두 꺼지고, SessionStart는 예전처럼 `latest.md`만 가리킵니다.
- PreInvocation은 `lit` 라우터입니다. agy에는 프롬프트 훅이 없으므로, 한 턴의 첫 모델 호출에서 라우터가 대화 기록의 가장 최근 프롬프트를 읽고, 다시 진입 규칙을 적용한 뒤, 읽을 스킬 파일을 알리는 단계 하나를 끼워 넣습니다.
- PostInvocation과 Stop은 agy가 미리 실행할 수 없는 검사를 맡습니다([한계](#지금-agy가-막아-두는-것) 참고). Stop은 끝나지 않은 턴도 붙잡으며, 자세한 내용은 [붙잡힌 턴](#붙잡힌-턴과-ledger)에 있습니다.
- PreToolUse는 lit-plan이 켜져 있는 동안 쓰기가 가능한 하위 에이전트를 거절합니다. 또 `lit check-back` 턴과 화면 audit 턴은 읽기 전용으로 두고, `lit workflow` 뒤에는 당신의 `yes`까지 `run_workflow`를 붙잡으며, 다른 대화가 승인된 실행을 쥐고 있는 동안 두 번째 대화의 쓰기를 거절합니다.
- PostToolUse는 경로가 켜져 있는 동안 도구 호출마다 `.litgravity/ledger/<대화>.jsonl`에 한 줄을 남깁니다. 키 모양의 값은 가립니다. ledger가 조용하면 훅이 불러와지지 않은 것입니다.

</details>

### 상태 표시줄

프롬프트 아래 상태 표시줄이 지금 작업이 어디쯤인지 보여 줍니다. 모델과 강도, 컨텍스트와 쿼터 게이지(컨텍스트 게이지는 1퍼센트마다 움직입니다), 시계가 달린 지금 경로, 현재 단계가 켜진 경로 지도입니다. 폭이 60칸 이상이고 높이가 20줄 이상인, 256색이나 트루컬러의 어두운 터미널(256색만 알리는 터미널도 이제 카드를 받고, macOS Terminal.app은 `LITGRAVITY_HUD_COLOR=256`이나 어두운 `COLORFGBG`가 필요합니다)에서는 테두리 카드가 됩니다. 알약과 게이지가 둥글고, 다음 할 일과 마지막 도구, 레인과 스킬이 함께 나오며, 반쯤 잠긴 해와 반짝이는 바다가 놓입니다. 아래 그림은 실제 렌더러의 출력을 그린 것으로, `lit`을 치기 전, 루프가 일하는 중, 답을 기다릴 때입니다.

<p align="center"><img src="./docs/assets/litgravity/status-states.webp" width="960" alt="테두리 카드로 그린 상태 표시줄의 세 가지 모습. 모두 오른쪽에 반쯤 잠긴 줄무늬 해와 바다가 있습니다. lit 전에는 READY와 아직 lit 경로가 없다는 말이 보이고, 아래쪽 테두리에 모델, 42퍼센트 컨텍스트 게이지, 쿼터, 브랜치가 있습니다. lit-loop가 일하는 중에는 GREEN이 둥근 알약으로 켜진 PIN부터 RECORD까지의 지도, 마지막 도구와 지난 시간, 게이지가 달린 기준 1/2과 다음 할 일, 스킬 칩이 더해집니다. 답을 기다릴 때는 테두리와 알약, 해가 호박색이 되고 YOUR TURN이 보입니다." /></p>

해는 글자가 쓰지 않는 칸에만 그려지고, 글자가 자리를 쓰면 작아집니다. 노을은 agy가 줄을 다시 그리는 동안 시계를 따라 움직이고, 다시 그리지 않으면 쉽니다. 다시 그리는 빈도는 agy가 정하고, 해가 선 자리는 그대로입니다. `NO_COLOR`, 16색, ASCII 모양, 좁거나 낮은 창, 밝은 배경이라고 알리는 터미널에서는 한 줄 그대로이고, 어느 경우인지는 `litgravity doctor`가 알려 줍니다. 설치할 때 `--status-line`을 주면 켜집니다. 칸 구성, 색, 둥근 모양과 네모난 모양, 평문 모양, `lit adhd`·YOUR TURN·검토 레인·DONE 모양은 [참고 문서](./docs/reference_ko-KR.md#상태-표시줄)에 있습니다.

카드는 지금 사실인 것만 보여 주고, 뒷받침할 사실이 없는 부분은 비워 둡니다. agy가 수치를 보내면 쿼터 가장자리에 5시간 한도와 주간 한도가 나란히 나오고, 지금 속도로는 초기화 전에 바닥날 때만 `out ~2h` 같은 대략적인 경고가 붙습니다. 아래쪽 가장자리에는 지난 턴의 무게와 캐시 비율(`turn +1.7k · cache 91%`)이 더해집니다. 10분 동안 말이 없는 도우미는 호박색으로 바뀌며 `quiet for 12m`이라고 적힙니다. agy가 불러온 것보다 새 LitGravity가 설치되어 있으면 `restart to <version>` 칩이 뜨고, 자동 인계 기준을 정해 두었으면 `handoff@65%`가 보입니다. 단계가 기다리는 동안 카드는 `2 parked`, `paused · approval needed`, `paused · waiting on you` 중 하나를 말합니다. `look`, `motion`, `accent`, `appearance`, `glyphs` 설정이 그리는 방식을 바꾸고, `litgravity config`가 모두 보여 줍니다.

### 알아서 쓰는 스킬과 하위 에이전트

프롬프트를 `lit`으로 시작하면 LitGravity가 맞는 스킬을 고르고, 주요 스킬의 핵심 단계를 같은 메모에 담아 agy에게 줍니다. 그래서 모델은 파일을 열지 않고도 그 단계를 압니다. 핵심 단계를 담는 스킬은 일곱 개로, debugging, refactor, review-work, litresearch, structural-search, lit-humanizer, lit-crucible입니다. agy는 파일을 처음 고치기 전에 `Skills: debugging use`처럼 무엇을 쓰는지 한 줄로 밝히고 그 단계를 따릅니다. 핵심 단계가 없는 스킬은 그 일이 시작될 때 전체를 읽거나, 이유 한 줄과 함께 건너뜁니다.

일이 크거나 위험하면 하위 에이전트도 부릅니다. 이 판단은 `lit` 작업 프롬프트(`lit-loop`, debugging, refactor, structural search)의 말만 보고 다섯 칸짜리 사다리에서 내리고, 메모에 `Route:` 한 줄을 더합니다. 하위 에이전트를 직접 시작하는 훅은 없으므로, 이 줄은 모델이 따르는 안내입니다.

- **single.** 질문, 작은 수정, 서로 얽힌 편집은 한 번에 끝냅니다. 아래 칸에 맞지 않는 것도 같습니다.
- **explore.** 저장소 전체를 가로질러 읽는 일은 읽기만 하는 `librarian-researcher`가 먼저 봅니다.
- **parallel.** 이름을 댄 여러 패키지에 걸친 일은 패키지마다 하위 에이전트를 하나씩 두고, 파일을 쓰는 쪽은 자기 브랜치에서 일합니다.
- **fan-out.** 비슷한 항목이 수십 개면 먼저 에이전트 수와 비용을 알려 주고 한 번 묻습니다.
- **review.** 마이그레이션, 로그인·토큰 코드, 릴리스, 배포 같은 위험한 변경은 끝내기 전에 새 `quality-reviewer`가 봅니다.

`npx @litfamily/litgravity why "<프롬프트>"`는 그 프롬프트가 어떤 경로를 타고 어떤 규칙이 골랐는지 보여 주며, 아무것도 쓰지 않습니다. `lit` 없는 프롬프트에는 이 중 아무것도 붙지 않습니다.

## 확장

LitGravity는 agy용 LitFamily 코어이고, 그 자체로 완결되어 있습니다. 계획, 구현, 확인, 조사, 인계, `lit` 라우터가 모두 이 패키지에 들어 있습니다. 파일을 만드는 스킬(슬라이드, Word 문서, 다이어그램, 장치도, 그림, 화면, 영상, README 커버)은 저마다 엔진을 끌어오고 예전에는 패키지의 대부분을 차지했지만, 실제로는 대개 한두 개만 씁니다. 그래서 이제 이 스킬들은 LitFamily 확장으로 확장 선반인 wjgoarxiv-skills 저장소 한곳에 있고, 스킬마다 agy용 폴더가 있습니다.

그림 왼쪽은 모두 npm 패키지에 들어 있고, 코어는 오른쪽 없이도 계획하고, 구현하고, 확인하고, 조사하고, 인계까지 합니다. 쓰는 확장을 LitGravity와 함께 설치하면 LitFamily를 온전히 쓸 수 있고, 나머지를 설치하지 않아도 코어에서 빠지는 것은 없습니다.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/litgravity/diagrams/core-extensions.ko.dark.png">
    <img src="./docs/assets/litgravity/diagrams/core-extensions.ko.light.png" width="900" alt="두 영역으로 나뉜 그림. 왼쪽 LitGravity 플러그인에는 아홉 묶음(루프와 목표, 아이디어와 계획, 구현, 검토와 정리, 조사와 지식, 팀, 글, 이어가기와 안내, 도구)으로 나눈 코어 스킬 33개, 에이전트 11개, 훅 6개, 그리고 옛 이름을 지키는 스텁 10개(lit-pptx, lit-docx, lit-xlsx, lit-diagram-drawer, lit-schematic, lit-scientific-visualization, frontend-ui-ux, visual-qa, lit-typographic-motion, readme-studio)가 있다. 오른쪽 wjgoarxiv-skills 확장은 decks, documents, sheets, figures, design, video-covers 여섯 패밀리이고 폴더는 variants/litgravity/<id>다. 그 폴더에서 install <id> --yes 화살표가 litgravity extensions install 카드로 간다. 카드에는 네 단계가 번호로 적혀 있다. 같은 이름 스킬을 확인하고 있으면 멈춤, 옛 사본은 통째로 ~/.gemini/extension-backups/<날짜>/로 옮김, 비운 자리에 복사, 사본 안에 영수증 쓰기. 새 사본 + 영수증 화살표가 agy 사용자 스킬 ~/.gemini/config/skills/<id>로 이어지고, 이 스킬은 /<id>로 응답한다. 스텁에서도 설치돼 있으면이라는 화살표가 같은 곳으로 간다. 그 아래 카드에는 나머지 동사 list, check, update, remove, prune-backups가 있고 --yes 전에는 계획만 출력한다고 적혀 있다. 설치돼 있지 않으면 스텁은 이 명령과 손으로 붙여 넣는 네 줄을 알려 준다는 메모가 붙어 있다.">
  </picture>
</p>

| wjgoarxiv-skills의 묶음 | 확장 |
|---|---|
| `decks` | `lit-pptx` |
| `documents` | `lit-docx` |
| `sheets` | `lit-xlsx` |
| `figures` | `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization` |
| `design` | `frontend-ui-ux`, `visual-qa` |
| `video-covers` | `lit-typographic-motion`, `readme-studio` |

LitGravity는 확장마다 옛 이름으로 짧은 스텁을 남겨 두므로, `lit deck …`, `lit motion …`, `/litgravity:lit-pptx` 같은 요청은 여전히 쓸모 있는 곳에 닿습니다. 스텁은 설치된 사본이 있으면 턴을 그 사본에 넘깁니다. 아직 설치하지 않았으면 에이전트가 y/N을 한 번 묻고(기본값은 아니요), 분명한 yes가 오면 설치 명령을 직접 실행한 뒤 하던 요청을 이어 갑니다. no이면 아무것도 설치하지 않고 그 대화에서 다시 묻지 않습니다. 대화형 `install`이나 `update`의 끝에서도 같은 제안이 묶음 전체에 한 번 나오고, 거절은 기억되어 다음 업데이트는 조용하며, 터미널이 없으면 한 줄만 출력하고 묻지 않습니다.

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

새 대화를 열거나 `/skills reload`를 입력하면 스킬이 `/<id>`로 답합니다. 손으로 설치하는 네 줄과 워크스페이스 전용 줄, 사본을 업데이트하고 지우는 방법은 [참고 문서](./docs/reference_ko-KR.md#확장을-손으로-설치하기)에 있습니다.

## lit 한 턴이 도는 방식

대화를 돌리고 모델을 고르는 것은 여전히 agy입니다. LitGravity는 직접 읽을 수 있는 평범한 파일로 정해진 순서를 더하므로, 어디까지 했는지 다시 설명하거나 무엇이 실제로 돌아가는지 손으로 확인할 일이 줄어듭니다.

| agy가 하는 일 | lit이 더하는 일 |
|---|---|
| 한 줄만 치면 빠르게 시작합니다 | 첫 편집 전에 `plans/`에 계획을 적습니다 |
| 대화가 길어져 컨텍스트가 차면 지난 대화를 잊습니다 | 다음 턴이 읽을 `.litgravity/` 인계를 남깁니다 |
| 모델이 그렇다고 하면 끝냅니다 | 계획에 맞춰 확인하고, 확인하지 못한 곳은 미확인으로 표시합니다 |

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/litgravity/diagrams/lit-route.ko.dark.png">
    <img src="./docs/assets/litgravity/diagrams/lit-route.ko.light.png" width="900" alt="agy에서 lit 한 턴이 도는 흐름도. lit plan a tiny todo app을 입력하면 PreInvocation 훅이 대화 기록에서 프롬프트를 읽고 lit-plan/SKILL.md를 먼저 읽으라는 단계 하나를 주입한다. 모델 호출 뒤 PreToolUse 훅이 invoke_subagent 직전에 확인하고 하위 에이전트 11종 가운데 하나를 시작하게 두는데, lit-plan 중에는 읽기 전용만 허용한다. 도구 호출마다 PostToolUse 훅이 .litgravity/ledger/<conversation>.jsonl에 한 줄을 기록한다. PostInvocation 훅은 경계와 문장을 검사해 plans/ 밖에서 바뀐 파일을 사용자에게 알리고 그대로 두라고 모델에게 요청한다(턴마다 최대 두 번). Stop 훅은 남은 일이 있는지 묻는다. 붙잡으면 턴이 이어지고(연속 최대 세 번, pause로 풀림), 풀어 주면 턴이 끝난다. 아래 다음 턴들: plans/<slug>.md에 대한 lit start, 다섯 레인(goal, qa, quality, security, context)의 lit review, .litgravity/handoff/latest.md를 쓰는 lit handoff, 그리고 다음 대화에 그 메모의 내용을 넣어 주는 SessionStart 훅.">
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

이제 계획은 끝났는지를 기계가 확인할 수 있는 모양으로 적습니다. `## Done when` 블록에 `npm test` 같은 명령 하나를 씁니다. 승인할 때 lit-plan이 이를 목표 문장으로 바꾸고, 애매한 말과 바깥으로 내보내기만 하는 단계는 거절하고, 명령을 한 번 돌려 지금은 목표가 거짓임을 확인한 뒤 `Approve plan and start work? (yes / yes goal / no)`라고 묻고, 다음 줄에 걸 목표를 보여 줍니다. `yes`는 목표 없이 그 계획으로 start-work를 시작하고, `yes goal`은 시작하면서 목표도 겁니다. `goal: native` 줄이 있는 계획은 대신 `Approve plan, start work and set goal: /goal <cond>? (yes / edit / no)`라고 묻고, 그 `yes`가 둘 다 합니다. 물어본 대화에서만 답할 수 있습니다. 답하기 전에 `review-plan plans/<slug>.md`(또는 `lit plan review`)로 계획을 읽기 전용으로 리뷰할 수 있고, 이 리뷰는 행마다 누가 실행하는지도 점검합니다. 확인 명령을 목표로 만들 수 없으면 질문이 `Approve plan and start work? (yes / no)`로 줄고, 왜 그런지 한 줄이 붙습니다. 시작이 거절되면(계획이 없거나 이 대화가 이미 start-work를 돌리는 중) 목표도 걸리지 않습니다. 훅은 agy의 `/goal`을 대신 칠 수 없어서 답장에 붙여 넣을 한 줄을 주고, LitGravity는 턴이 끝날 때마다 같은 조건을 확인해 달성되면 알려 줍니다. `lit cancel`은 LitGravity가 건 목표만 지우고, 직접 건 목표는 건드리지 않습니다.

`lit adhd`는 이제 여섯 줄쯤 되는 카드 하나로 답합니다. 지난번 이후 바뀐 것, 지금 할 일 하나, 그대로 칠 말, 이유, 기록을 얼마나 읽었는지가 들어 있습니다. 끝났다는 말만으로는 끝난 것으로 치지 않고, 커밋이나 줄이 모두 체크된 계획만 셉니다. 예전 보드는 `lit adhd detail`에 있고, `lit adhd recap`은 폴더의 여정 지도를 그립니다(끝난 계획을 잇는 길, 지금 도는 것, 나를 기다리는 것, 북극성까지의 거리, 다음 한 걸음). `lit adhd recap <세션>`은 대화 하나를 보여 주고, 예전 `lit recap`도 아직 통하며 옮겼다고 알려 줍니다.

### 계획 턴이 할 수 있는 일

`lit plan` 턴은 계획만 합니다. agy에는 쓰기가 일어나기 전에 안전하게 멈출 방법이 없어서([한계](#지금-agy가-막아-두는-것) 참고), 대부분은 먼저 요청하고 나중에 확인하는 방식입니다.

- 라우터는 모델에게 `plans/`와 `.litgravity/` 아래에만 쓰고 셸은 읽기 전용 명령만 쓰라고 알립니다. 쓰기나 명령을 실제로 허락할지는 여전히 사용자의 승인 확인이 정합니다.
- 모델 호출이 끝날 때마다, 그리고 턴이 끝날 때 경계 검사가 턴 시작 때의 작업 공간 상태와 지금을 비교합니다. `plans/` 밖에서 바뀌거나 지워진 파일은 보고되고, 모델은 그 파일을 사용자에게 알리고 그대로 두라는 요청을 받습니다. 턴당 최대 두 번입니다. 디스크에 아무것도 바꾸지 않은 명령은 이 검사에 흔적을 남기지 않습니다.
- 하위 에이전트는 읽기 전용이 아니면 시작 전에 거절됩니다. 허용되는 것은 lit-planner, librarian-researcher, lit-verifier, quality-reviewer, 한국어 글 에이전트입니다.

경로 상태는 프로젝트 밖의 `~/.local/state/litgravity/`에 있어서, 계획 턴이 다루라고 안내받는 파일과 떨어져 있습니다. 그 상태가 손상되면 하위 에이전트 제한과 계획 게이트는 켜진 채로 남고, 사라지면 훅이 옆에 둔 경로 기록을 대신 읽습니다.

### 붙잡힌 턴과 ledger

공정 설비로 생각하는 편이 편하다면, 같은 흐름을 플랜트로 그려 두었습니다. 프롬프트가 원료로 들어오고, PreInvocation 라우터가 헤더 노릇을 하며, 경로 단어마다 해당 용기로 가는 라인이 열립니다. 읽기 쉽게 하려고 단계를 한 줄로 이어 그렸지만, agy에서는 단계마다 따로 입력하는 `lit` 프롬프트이고 보통 다음 턴에 옵니다.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="./docs/assets/litgravity/schematic/lit-plant.ko.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/litgravity/schematic/lit-plant.ko.png">
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/litgravity/schematic/lit-plant-loop.ko.dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/litgravity/schematic/lit-plant-loop.ko.webp">
    <img src="./docs/assets/litgravity/schematic/lit-plant-loop.ko.webp" width="900" alt="agy의 lit 워크플로를 공정 흐름도로 그린 그림. lit 프롬프트와 지난 인계 메모가 PreInvocation 라우터로 들어간다. 위쪽 헤더에서 경로 단어마다 라인이 내려가 lit plan은 lit-plan, lit start는 start-work, lit review는 review-work 용기로, lit handoff는 lit-handoff 유닛으로 간다. lit-plan과 start-work 사이에는 분석계 AIC-101(Stop: 계획 파일 있나?)이 삼방 밸브를 움직여 턴을 풀어 주거나 되돌리고, start-work와 review-work 사이에서는 AIC-102(Stop: 열린 행 있나?)가 같은 일을 한다. 용기마다 샘플 라인이 PostToolUse ledger(.litgravity/ledger/<conversation>.jsonl)로 내려간다. lit-handoff 유닛은 latest.md를 도면 밖으로 내보낸다. 스트림 표에는 경로마다 스킬, 산출물(plans/<slug>.md, 계획 행 체크와 테스트 실행, file:line을 앞세운 발견 사항, .litgravity/handoff/latest.md), Stop 훅이 붙잡는지가 정리되어 있다. 움직이는 버전에서는 모든 스트림을 따라 점선이 흐른다.">
  </picture>
</p>

용기마다 샘플 라인이 ledger로 빠지고, 인계 메모는 오른쪽으로 나가 다음 대화를 기다립니다. 용기 사이에서는 Stop 훅의 분석계 두 대가 일이 남은 턴을 붙잡습니다.

| 경로 | 끝에서 붙잡히는 동안 |
|---|---|
| lit-plan | `plans/<slug>.md`가 아직 없습니다 |
| start-work | 승인된 계획에 열린 행이 있습니다 |
| litgoal, lit-loop | 목표 기록에 열린 기준이 있습니다 |

계획 턴과 목표 턴은 진전 없이 연달아 최대 세 번 붙잡힙니다. `pause`라고 말하거나 ledger에 `BLOCKED at row N:`, `PAUSED at row N:`, `CANCELLED:`를 적으면 풀립니다. 아래 갈무리는 아무것도 쓰지 않은 계획 턴이 실제로 붙잡힌 모습입니다.

### 자리를 비운 사이 끝나는 start-work

계획을 승인하면 start-work는 당신 없이 끝까지 가도록 만들어져 있습니다. 턴이 끝날 때마다 Stop 훅이 계획을 보고, 다음 열린 행으로 모델을 한 번 밀어 줍니다. 모든 행에 체크가 되고 계획의 `## Done when` 검사(예: `check: \`npm test\``)가 통과하면, 실행은 한 줄을 남기고 스스로 닫힙니다. 두 번 밀어도 바뀐 것이 없으면 실행이 마무리됩니다. 기본 형태에서는 아래의 보고서 하나로, 묻는 형태에서는 받은편지함 하나로 끝납니다. 그냥 `stop here`나 `멈춰`라고 하면 멈추고, `lit pause`와 `lit resume`은 멈추고 다시 깨웁니다.

**기본값: 아무에게도 묻지 않습니다.** 직접 입력해 시작한 실행은 zero-touch입니다. 1번 행 전에 훅이 작업 공간 파일의 복원 지점을 비공개 git 저장소 `.litgravity/snapshots.git`에 저장합니다. `.env`, 키, `node_modules`, 5 MB가 넘는 파일은 빠지고, 500 MB가 넘거나 파일이 5만 개가 넘는 작업 공간에는 복원 지점이 만들어지지 않습니다. 그다음 모델이 로컬 단계를 모두 스스로 실행하고, 다음만 따로 둡니다. push, 태그, 배포, 버전 올리기, 릴리스. agy 자체 설정에 쓰기. 기록을 바꾸는 git 명령. 계획의 Run charter가 허락하지 않은 커밋. 비밀값과 설정 파일. `.git` 안이나 프로젝트와 임시 폴더 밖에 쓰기. 내려받은 것을 바로 셸에 넘기기. `sudo`. 저장된 자격 증명을 출력하는 명령. 따로 둔 단계는 "did not run"으로 기록되고, 아무도 답을 기다리지 않습니다.

더 할 수 있는 행이 없으면 실행은 보고서 하나로 끝납니다. 한 일, 남은 행과 그 이유, 따로 둔 단계를 직접 실행할 수 있는 명령으로, 그리고 파일을 되돌리는 한 줄입니다.

```bash
node <플러그인 폴더>/hooks/lib/restore.mjs <실행 id> --workspace <폴더>
```

`--exact`를 붙이면 실행이 새로 만든 파일도 지웁니다. 복원 지점에 든 파일은 모두 저장된 내용으로 돌아가며, 실행 뒤에 당신이 고친 파일도 마찬가지입니다. 실행 뒤에 새로 생긴 파일은 `--exact`를 붙이지 않으면 그대로 남습니다. 복원 지점은 최근 다섯 개를 남깁니다. git이 없거나 복원 지점을 저장하지 못하면 실행은 그 사실을 한 번 알리고 아래의 묻는 형태로 돌아갑니다. agy는 쉘 명령이 돌기 전에 훅이 막을 길을 주지 않으므로, 따로 두는 목록은 모델에게 지침으로, 그리고 모델이 보류한 단계를 거르는 검사로 전달됩니다. 모델이 보류하지 않고 실행한 명령에는 복원 지점이 안전망입니다.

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

계획에 `Run charter: commit on <branch> in <repo>` 줄이 있으면, 당신이 `yes`라고 답한 뒤 그 브랜치에 커밋할 수 있습니다. 작업 폴더 밖의 저장소여도 됩니다. 목표는 `yes goal`이나, `goal: native` 줄이 있는 계획에 대한 `yes`로만 걸리고, 그 목표는 실행이 당신을 기다리거나 30턴이 지나면 스스로 끝납니다. 자식 레인은 `invoke_subagent` 호출부터 그 호출이 돌아올 때까지 실행 중으로 세고, 끝난 실행도 그 레인을 기다립니다. 단계 구분, 한계, 그리고 agy가 여기서 못 하는 일은 [참고 문서](./docs/reference_ko-KR.md#자동-실행과-미뤄-둔-단계)에 있습니다.

`lit` 없는 프롬프트는 조용합니다. 예외는 "plot this csv" 같은 요청에 맞는 확장을 설치해 둔 경우입니다. 그때는 훅이 그 확장을 알려 주고 모델이 고르게 두며, "none"도 늘 함께 줍니다. 핵심 스킬은 `lit` 없이는 권하지 않고, 맞는 것이 없으면 아무것도 붙이지 않습니다.

<p align="center"><img src="./docs/assets/litgravity/handoff-hold.webp" width="960" alt="터미널 갈무리. 계획 파일 없이 끝난 lit plan a tiny todo app 프롬프트 뒤에 Stop 훅이 decision continue와 계획 파일을 요구하는 lit-plan 게이트 사유로 답합니다. 아래쪽에는 read_file 도구 호출을 기록한 ledger 한 줄이 보입니다." /></p>

## 지금 agy가 막아 두는 것

아래는 실제 설치에서 확인한 agy 1.4.3의 사실입니다. LitGravity는 이 한계 안에서 동작하며, 항목마다 전체 내용은 [참고 문서](./docs/reference_ko-KR.md#지금-agy가-막아-두는-것-자세히)에 있습니다.

- **쓰기 전에 막을 수 없습니다.** agy의 PreToolUse 훅은 보이는 모든 호출에 결정을 내려야 하므로, LitGravity는 파일 변경과 글을 일어난 뒤에 확인합니다. 유일한 사전 차단은 lit-plan 턴에서 쓰기가 가능한 하위 에이전트입니다.
- **헤드리스 실행은 물어볼 수 없습니다.** `agy -p` 실행이 명령을 실행하거나 파일을 쓸 수 있는지는 계정의 agy 권한 설정에 달려 있고, 거부되면 실행이 끝납니다. 스킬은 먼저 읽고, 필요한 권한을 적어 `BLOCKED`로 보고합니다.
- **이미지 보기.** agy의 모델은 `read_file`로 PNG를 보고, 시각 스킬의 모든 확인 단계가 이것에 기댑니다.
- **Starter Quota.** 모델 호출은 모두 계정 할당량에서 차감되므로, 테스트와 확인은 비용이 들지 않는 `agy plugin validate`와 `/hooks`, `/skills`, `/agents`를 씁니다.
- **압축 이벤트도, 슬래시 명령 폴더도, 플러그인의 MCP 서버도 아직 없습니다.** 인계 메모, 명령 역할을 하는 스킬(`/litgravity:<스킬-id>`), 스크립트 하위 명령이 그 자리를 채웁니다.
- **lsp 도구가 없습니다.** `lsp`와 `lsp-setup` 스킬은 언어별 검사기를 명령줄에서 돌립니다.

## 안전과 제거

수명 주기 명령은 모두 `--dry-run`으로 먼저 미리 볼 수 있고, 훅이 하나 깨져도 대화는 계속됩니다. 대화가 프로젝트에 만든 파일(`plans/`, `.litgravity/`)은 그대로 남습니다.

| 작업 | 명령 |
|---|---|
| 설치 | `npx @litfamily/litgravity@latest install` |
| 업데이트 | `npx @litfamily/litgravity@latest update` (레지스트리에 묻고, 검증하고 그 자리에서 교체하며 설정은 그대로) |
| 모든 설정 | `npx @litfamily/litgravity config` (각 값과 고를 수 있는 값을 보여 주고 아무것도 쓰지 않음. `config <키> <값>`은 하나를 바꿈) |
| 전역 규칙 끄기/켜기 | `npx @litfamily/litgravity config agentFile off` (또는 `on`) |
| start-work 실행 방식: 묻지 않음, 또는 미뤄 두고 묻기 | `npx @litfamily/litgravity config autonomy zero-touch` (또는 `ask`, 값 없이 쓰면 지금 값을 보여 줌) |
| 프로젝트 블록 | `npx @litfamily/litgravity agent-file project --dir <경로>` (저장소의 `AGENTS.md`에 표시된 블록만 씀) |
| 확인 | `npx @litfamily/litgravity@latest doctor` |
| 확장 | `npx @litfamily/litgravity extensions list` (그다음 `install`, `update`, `remove`, `check`, `prune-backups`) |
| 제거 | `npx @litfamily/litgravity uninstall --yes` |

설치기는 자기 플러그인 폴더, 데이터 디렉터리, 규칙 파일, 그리고 요청했을 때 상태 표시줄 키와 `--round`의 아이콘 글꼴 파일만 쓰며, agy 자격 증명 파일은 읽지 않습니다.

명령 몇 개는 읽기만 하거나 LitGravity 자신의 폴더 밖에는 아무것도 쓰지 않습니다. 하나씩 자세한 내용은 [참고 문서](./docs/reference_ko-KR.md#설정과-작은-명령)에 있습니다.

- `why "<프롬프트>"`는 그 프롬프트가 탈 경로를 보여 줍니다. `inbox`는 이 폴더의 start-work 실행이 보류한 것을 훅이 가진 파일 그대로 보여 줍니다. `evidence`는 열린 목표의 기준, 도우미 레인, 게이트를 보여 줍니다. `sessions`는 이 폴더에서 살아 있거나 기다리는 lit 대화를 나열합니다.
- `prune`(또는 프롬프트 `lit prune`)은 agy가 여기서 읽는 메모리·규칙 파일 가운데 무겁거나 저장소를 되풀이할 뿐인 것을 보고하고, 어느 파일도 바꾸지 않습니다.
- `workflow-check`는 이 agy가 워크플로와 `/goal`을 돌릴 수 있는지 알려 줍니다. `public-read <https-url>`은 공개 페이지 하나를 읽고, 로그인 벽이나 확인 페이지에서는 내용을 돌려주지 않고 멈춥니다.
- `path`는 설치된 플러그인 폴더를 보여 주고, `run -- <agy 인자>`는 LitGravity가 설치된 뒤 agy를 시작합니다. `invite @<github-id>`는 누가 초대했는지 이 컴퓨터에만 기록합니다.

<details>
<summary>각 부분이 쓰는 곳과 남기는 것</summary>

- 설치기는 자기 플러그인 폴더, 데이터 디렉터리(`$XDG_DATA_HOME/litgravity`), agy 전역 규칙 폴더의 전용 규칙 파일, 그리고 요청했을 때 agy 사용자 설정의 상태 표시줄 키와 글꼴 폴더의 아이콘 글꼴 파일 두 개(`--round`)만 씁니다. 설정 파일은 먼저 백업합니다. agy 자격 증명 파일은 읽지 않습니다. 설치기가 쓰지 않은 규칙 파일은 합치지 않고 첫 쓰기 전에 설치를 멈춥니다.
- 심볼릭 링크이거나, 남의 파일이거나, 설치 뒤 수정된 대상은 첫 쓰기 전에 설치를 멈춥니다. 수정한 사본을 남기고 싶으면 설치기가 알려 주는 명령으로 `~/.local/share/litgravity/saved/<범위>-<날짜>`에 옮깁니다. 이 폴더를 agy 플러그인 폴더 밖에 둔 데는 이유가 있습니다. agy는 플러그인 폴더에 있는 폴더를 모두 불러오므로, 플러그인 옆에 둔 사본은 두 번째 LitGravity로 돌아갑니다. `doctor`는 그런 사본이 남아 있으면 경고합니다. `--dry-run`은 아무것도 바꾸지 않습니다.
- `extensions`는 범위에 맞는 agy 스킬 폴더(`~/.gemini/config/skills/<id>` 또는 `.agents/skills/<id>`), `~/.gemini/extension-backups/`, 자기 원본 클론 `~/.cache/litgravity/extensions-src`에만 씁니다. 터미널이 없고 `--yes`도 없으면 계획만 출력하고, 터미널에서는 계획 뒤에 y/N을 묻습니다. 다른 곳에 둔 같은 이름의 스킬은 옮기지 않고, 영수증 없는 폴더는 제거하지 않으며, 지우는 일은 `prune-backups --yes`로 `~/.gemini/extension-backups/` 안에서만 합니다.
- 0.1.8까지의 릴리스는 엔진 캐시를 `~/.local/share/litgravity/runtime/`(`$XDG_DATA_HOME/litgravity/runtime/`)에 두었고, 150 MB가 넘기도 합니다. 이제 확장을 포함해 그곳을 읽거나 쓰는 것은 없고 `uninstall`도 남겨 두므로, 공간이 필요하면 그 폴더를 지우세요. 폴더가 남아 있는 동안은 `doctor`가 알려 줍니다.
- `lit team`은 팀 기록을 `.litgravity/team/<id>/`에 두고, 바꿀 때마다 잠깐 `.lock` 폴더를 잡습니다. 죽은 프로세스가 남긴 잠금은 저절로 풀립니다. 주인 기록이 없거나 주인 프로세스가 사라진 채 30초가 지나면, 또는 그 pid를 다른 프로그램이 물려받았더라도 10분이 넘으면 다시 가져옵니다. 그래도 팀 명령이 `team state lock timed out`으로 멈추면, 메시지에 잠금 폴더와 그 주인(pid와 잡은 시간, 또는 주인 기록 없음)이 나옵니다. 그 팀을 쓰는 대화를 닫은 뒤 메시지가 가리킨 폴더를 지우면 됩니다.
- agy를 시작하기 전에 `LITGRAVITY_HOOK_TRACE=<파일>`을 지정하면 훅 호출마다 한 줄씩 기록합니다. 지정하지 않으면 꺼져 있습니다.

</details>

## 참고 문서

[docs/reference_ko-KR.md](./docs/reference_ko-KR.md)에는 대부분 한 번만 필요한 내용을 모았습니다. [상태 표시줄](./docs/reference_ko-KR.md#상태-표시줄) 전체, [코딩 에이전트용 설치 프롬프트](./docs/reference_ko-KR.md#코딩-에이전트에게-설치-맡기기), [확장을 손으로 설치하기](./docs/reference_ko-KR.md#확장을-손으로-설치하기), [지금 agy가 막아 두는 것, 자세히](./docs/reference_ko-KR.md#지금-agy가-막아-두는-것-자세히)입니다.

## 패밀리

LitGravity는 LitFamily 패키지 일곱 개 중 하나이고, 각 패키지는 같은 일하는 방식을 코딩 에이전트 하나에 붙여 주며 따로 설치되고 따로 동작합니다. 쓰는 에이전트에 맞는 것 하나만 설치하면 되고, 다른 패키지는 필요 없습니다. 일곱 패키지와 각 패키지가 맡은 에이전트는 [LitFamily](https://github.com/wjgoarxiv/litfamily)에 모여 있습니다.

커버는 그려서 움직인 브랜드 그림이라 실제 agy 세션을 녹화한 장면은 들어 있지 않습니다. 시스템에서 동작 줄이기를 켜 두었다면 정지 프레임이 대신 보입니다.

## 라이선스

MIT. [LICENSE](./LICENSE)를 보세요.

LitGravity와 LitFamily 이름과 로고는 [상표 정책](./TRADEMARK.md)을 따릅니다.
