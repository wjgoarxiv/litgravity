<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/cover-motion-still.webp" /><source media="(prefers-reduced-motion: no-preference)" srcset="./docs/assets/cover-motion.webp" /><img src="./docs/assets/cover.webp" width="100%" alt="LitFamily 커버: 노을빛 터미널 화면입니다. LitGravity의 모서리가 둥근 상태 카드가 단계 지도, 계획 게이지, 스킬 알약, 컨텍스트와 쿼터 게이지와 함께 화면을 두르고, 가운데는 픽셀 글자 LITFAMILY와 줄무늬 해가 채우며 여덟 제품 이름 줄에서 LITGRAVITY가 켜지고, 아래에서는 agy 프롬프트에 요청이 입력됩니다." /></picture></p>

<h1 align="center">LitGravity</h1>
<p align="center"><strong>Keep the work lit.</strong></p>

<p align="center">LitGravity는 Google의 터미널 코딩 에이전트 Antigravity CLI(<code>agy</code>)에 붙이는 추가 기능입니다. 요청 앞에 <code>lit</code>을 붙이면 agy가 직접 테스트하고 무엇을 확인했는지 알려 줍니다. 긴 계획을 시작하기 전에는 LitGravity가 프로젝트 파일의 사본을 저장합니다.</p>

## 설치

```bash
npx @litfamily/litgravity@latest install
```

아무 폴더에서나 한 번만 실행하세요. Node.js 20 이상과, 한 번 로그인해 둔 Antigravity CLI가 있어야 합니다.

- **먼저 살펴보기:** `npx @litfamily/litgravity@latest install --dry-run`은 계획만 보여 주고 아무것도 쓰지 않습니다.
- **다시 빼기:** `npx @litfamily/litgravity@latest uninstall`은 LitGravity가 agy에 넣은 것을 지웁니다.

**그다음 할 일:**

1. **"Install"(설치) 질문에서 `y`를 누르세요.** 여기서 Enter는 **아니요**라서 아무것도 설치되지 않습니다. 그 앞에 질문이 하나 있습니다.
   채팅이 얼마나 차면 agy가 인계 메모를 쓸지 묻는데, Enter를 누르면 지금 설정 그대로이고 처음에는 꺼져 있습니다.
2. 질문이 최대 세 개 더 나오고, Enter는 모두 **아니요**입니다. agy가 읽을 짧은 규칙 파일, 추가 스킬 17개, 그리고 Tern 앱이 있을 때 거기에 넣을
   카드를 묻습니다. macOS와 Linux에서는 아이콘 글꼴이 하나도 없으면 작은 글꼴을 묻지 않고 넣습니다.
3. agy를 종료했다가 다시 시작합니다. agy가 알아서 불러오므로 따로 승인할 것은 없습니다.
4. 프로젝트를 열고 다음 요청 앞에 `lit`을 붙여 보세요.

**아래 그림에 나오는 상태 카드도 쓰고 싶다면** 설치 명령 끝에 `--status-line`을 붙이세요. 붙이지 않으면 카드는 꺼져 있습니다.

[질문마다 Enter가 하는 일](./docs/reference_ko-KR.md#설치-질문) ·
[모든 설치 옵션](./docs/reference_ko-KR.md#설치-옵션) ·
[LitGravity가 쓰는 곳 전부](./docs/reference_ko-KR.md#모든-명령과-쓰는-곳)

코딩 에이전트에게 맡겨도 됩니다. [이 프롬프트](./docs/reference_ko-KR.md#코딩-에이전트에게-설치-맡기기)를 붙여 넣으면 무엇이 바뀌는지 먼저 보여 주고,
좋다고 답할 때까지 기다립니다.

<p align="center">
<a href="https://www.npmjs.com/package/@litfamily/litgravity"><img src="https://img.shields.io/npm/v/@litfamily/litgravity?color=FF6337&amp;label=npm" alt="npm 버전" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litgravity"><img src="https://img.shields.io/npm/dm/@litfamily/litgravity?color=D7F75B" alt="월간 npm 다운로드" /></a>
<a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT 라이선스" /></a>
<a href="https://github.com/wjgoarxiv/litgravity/stargazers"><img src="https://img.shields.io/github/stars/wjgoarxiv/litgravity?style=flat" alt="GitHub 스타" /></a>
</p>

<p align="center"><a href="#설치"><img src="./docs/assets/readme/icon-book.svg" width="16" alt="" /> 설치</a> &nbsp; <a href="#볼-수-있는-것">볼 수 있는 것</a> &nbsp; <a href="#빠른-시작"><img src="./docs/assets/readme/icon-play.svg" width="16" alt="" /> 빠른 시작</a> &nbsp; <a href="#지금-agy에서-아직-안-되는-것">한계</a> &nbsp; <a href="#점검-업데이트-제거"><img src="./docs/assets/readme/icon-shield.svg" width="16" alt="" /> 업데이트·제거</a> &nbsp; <a href="./docs/reference_ko-KR.md">참고 문서</a> &nbsp; <a href="./README.md">English</a></p>

## 볼 수 있는 것

**쓰기 전에는** agy에게 기능을 하나 부탁하면 코드를 쓰고 끝났다고 말합니다. 다음 날 보니 테스트는 한 번도 돌지 않았습니다. 새 대화를 열면
프로젝트 설명을 처음부터 다시 해야 합니다.

**`lit`을 붙이면** 같은 요청이 이렇게 달라집니다. agy는 먼저 이 작업에서 "끝났다"가 무슨 뜻인지 적습니다. 그다음 실패하는 테스트를 추가하고,
코드를 고치고, 테스트를 다시 돌립니다. 답 끝에는 무엇을 확인했고 무엇을 확인하지 못했는지가 나옵니다.

요청 하나가 처음부터 끝까지 처리되는 모습입니다. 프롬프트 아래의 상태 카드가 지금 일하는 방식과 단계를 보여 줍니다. agy가 무언가 물으면
호박색으로 바뀌고, 확인이 하나 끝날 때마다 한 칸씩 체크됩니다.

<!-- demo-gif --><p align="center"><img src="./docs/assets/litgravity/demo-ignition-ko.webp" width="960" alt="LitGravity를 쓰는 agy 세션의 무음 반복 영상이며, 여덟 단계마다 자막이 붙습니다. 프롬프트 &quot;lit --shout 플래그가 대문자로 출력되게 고치고, 테스트도 같이 만들어 줘&quot;를 보내면 상태 카드가 lit-loop IGNITED를 말하고 PIN에서 RECORD까지의 지도를 그립니다. 목표가 기준 0/1로 정해지고, 에이전트가 질문하면 카드가 호박색 YOUR TURN으로 바뀝니다. 답한 뒤에는 증거 파일이 하나 생길 때마다 한 칸씩 체크됩니다. 새 테스트가 RED에서 실패하고 GREEN에서 통과하며, node greet.js --shout Ada가 HELLO, ADA!를 출력하고, lit-verifier가 기준을 확인합니다. 카드는 모든 칸이 체크된 채 DONE으로 끝납니다." /></p>

<p align="center"><sub>영상은 이전 릴리스에서 카드를 켜고(<code>--status-line</code>) 찍었습니다. 카드는 LitGravity가 직접 만든 출력입니다. 그 주변의 agy 화면은 다시 그린 것이고, 마지막 장면은 20초 뒤입니다.</sub></p>

## 빠른 시작

프로젝트에서 agy를 열고 평소처럼 부탁하세요. 앞이나 끝에 `lit`만 붙이면 됩니다.

```text
lit src/dates.js의 날짜 파싱 버그를 테스트와 함께 고쳐줘
```

답은 `🔥 LIT IGNITED · lit-loop`로 시작해 짧은 보고로 끝납니다. 프로젝트에 테스트 명령이 있으면 첫 답장에서 목표도 하나 제안합니다. `yes`라고
답하면 붙여 넣을 `/goal` 한 줄을 주고, 답하지 않아도 작업은 이어집니다.

<a id="이렇게-입력합니다"></a>

대부분은 이것으로 충분합니다. 알아 두면 좋은 말이 몇 가지 더 있습니다.

| 입력 | 얻는 것 |
| --- | --- |
| `lit plan <할 일>` | `plans/`에 쓴 계획과 시작해도 되는지 묻는 질문. `yes`라고 답하면 계획을 실행합니다 |
| `lit review` | 다섯 갈래로 살펴본 검토. 문제부터 알려 줍니다 |
| `lit research <질문>` | 출처가 달린 답 |
| `lit handoff` | 결정한 것과 다음 할 일을 적은 파일 |
| `lit now` | 일이 어디까지 왔는지와 내가 할 일 |
| `멈춰` | 작업을 잠시 멈춥니다. 계획은 `lit resume`으로 다시 이어 가고, `lit cancel`로 끝냅니다 |

`lit`을 붙이지 않은 프롬프트는 평소의 agy가 그대로 처리합니다. 예외가 두 가지 있습니다. "내가 뭐하면 돼?"처럼 상황만 물으면 `lit now`와 같은
답이 나옵니다. [확장](#확장)을 설치해 두었다면 요청에 맞는 확장이 있다고 agy에게 알려 줍니다.

[`lit`을 입력하는 모든 방법](./docs/reference_ko-KR.md#lit을-입력하는-모든-방법) ·
[모든 설정](./docs/reference_ko-KR.md#설정과-작은-명령)

## 이런 점이 좋습니다

<a id="자리를-비워도-이어집니다"></a>

### 파일을 먼저 저장하고 계획을 맡깁니다

`lit plan <할 일>`을 입력하고, 계획을 읽은 뒤 `yes`라고 답하세요. LitGravity가 먼저 프로젝트 파일의 사본을 저장합니다. 그다음 agy가 계획을
한 줄씩 처리하고, 그동안 LitGravity는 아무것도 묻지 않습니다.

직접 정해야 할 단계도 있습니다. 푸시, 태그, 배포, 버전 올리기, 비밀 정보, 프로젝트 밖에 쓰는 일입니다. 이런 단계는 하지 말고 적어만 두라고
agy에게 일러 둡니다. 끝나면 보고서 하나가 나옵니다. 아래 보고서에서는 네 줄 가운데 셋이 끝났고, 릴리스가 직접 할 일로 남았습니다.

<p align="center"><img src="./docs/assets/litgravity/showcase/run-end-report.webp" width="820" alt="터치 없는 종료 보고서. 계획은 4행 중 3행이 끝나고 4행은 BLOCKED로 남으며, 건너뛴 단계 둘(git push와 npm publish, 둘 다 실행되지 않음)이 거부 규칙과 함께 적히고, restore.mjs 명령이 든 복원 지점 줄과 아무것도 답을 기다리지 않는다는 마지막 줄이 붙습니다." /></p>

<p align="center"><sub>agy는 스크립트가 쓴 글을 화면에 보여 주지 않습니다. LitGravity가 모델에게 이 보고서를 건네면 모델이 옮겨 줍니다.</sub></p>

결과가 마음에 들지 않으면 보고서의 복원 명령을 터미널에 붙여 넣으세요. 저장해 둔 파일이 작업을 시작할 때의 모습으로 돌아갑니다. 이때 밀려난
파일은 `.litgravity/restored-over/`에 남습니다.

자리를 비우기 전에 알아 두세요.

- **하지 말라고 한 단계는 지시일 뿐입니다.** agy에는 명령이 실행되기 전에 추가 기능이 안전하게 막을 방법이 없어서, 모델이 그런 명령을 실행할
  수도 있습니다. 사본으로 파일은 되돌릴 수 있지만 이미 나간 푸시는 되돌릴 수 없습니다.
- 사본을 저장하려면 Git이 필요합니다. 사본을 저장하지 못하면 그 사실을 한 번 알리고, 위험한 단계는 모아 두었다가 승인을 받습니다.
- agy가 원래 묻는 권한 질문은 그대로 나올 수 있고, 답할 때까지 작업이 멈춰 있을 수 있습니다.
- 커밋은 계획에 `Run charter: commit on <브랜치> in <저장소>` 줄이 있을 때만 하게 되어 있습니다. 이것도 지시입니다.
- 작업이 끝난 뒤 직접 고친 파일도 저장된 내용으로 돌아갑니다. 되돌리기 전에 따로 복사해 두세요.

그런 단계를 매번 직접 정하고 싶다면 `npx @litfamily/litgravity@latest config autonomy ask`를 실행하세요.
[실행이 움직이는 방식](./docs/reference_ko-KR.md#자리를-비운-사이-끝나는-start-work)

### 오늘 멈추고 내일 이어 갑니다

멈추기 전에 `lit handoff`라고 치세요. agy가 결정한 것과 다음 할 일을 적어 둡니다. 사흘 안에 같은 폴더에서 새 대화를 열면 그 메모로 시작합니다.
깜빡해도 짧은 메모는 남습니다. `lit`을 쓴 대화에서는 턴이 끝날 때마다 LitGravity가 마지막 상태를 저장하기 때문입니다.

채팅이 길어졌을 때도 도움이 됩니다. agy에서는 추가 기능이 대화를 줄일 수 없으니 새 대화를 열면 되고, 새 대화는 메모에서 이어집니다. 채팅이
예를 들어 40% 찼을 때 agy가 알아서 자세한 메모를 쓰게 할 수도 있습니다. 숫자는 설치할 때 정하거나 나중에
`npx @litfamily/litgravity@latest config autoHandoffDefault 40`으로 정합니다. agy는 채팅이 얼마나 찼는지를 상태 표시줄에만 알려 주므로,
이 기능을 쓰려면 [상태 카드](#누구-차례인지-보입니다)를 켜 두어야 합니다.

흐름을 놓쳤다면 `lit now`를 치세요. 일이 어디까지 왔고 내가 할 일이 무엇인지 알려 줍니다. 새 대화에서는 최근 대화들을 모은 짧은 카드가 나오고,
`lit now 자세히`는 전체 보드를 보여 줍니다. [카드 모습 보기](./docs/reference_ko-KR.md#지금-상황-보기)

### 누구 차례인지 보입니다

상태 카드는 agy의 프롬프트 아래에 나옵니다. 지금 단계, 다음 할 일, 일하는 도우미, 채팅이 얼마나 찼는지를 보여 주고, agy가 알려 줄 때는 사용 한도를
얼마나 썼는지도 나옵니다. 아래 그림에서 호박색 카드는 내 답을 기다리는 중이고, 그 밑의 카드는 일을 끝냈습니다.

<p align="center"><img src="./docs/assets/litgravity/showcase/card-states.webp" width="820" alt="상태 카드 두 장을 위아래로 쌓은 그림. 위쪽은 호박색이고 모서리에 YOUR TURN이 있으며 기다리는 질문과 기준 1/2가 보입니다. 아래쪽은 PIN, RED, GREEN, VERIFY, REVIEW, RECORD가 모두 체크되어 있고 모서리에 DONE이 있습니다." /></p>

agy가 도우미를 보내면 도우미마다 한 줄씩 나옵니다.

<p align="center"><img src="./docs/assets/litgravity/showcase/card-lanes.webp" width="820" alt="도우미 레인 세 개 lit-executor, qa-runner, lit-verifier가 모두 실행 중이고 그중 둘은 단계 수가 적혀 있는 상태 카드. 위쪽은 GREEN 단계의 lit-loop입니다." /></p>

카드는 `--status-line`을 붙여 설치했을 때만 나옵니다. 256색을 쓰는 어두운 터미널에서 폭 60칸, 높이 20줄 이상이어야 합니다. 다른 터미널에서는 중요한
내용만 한 줄로 나오고, macOS Terminal.app도 처음에는 그렇습니다. [카드 자세히 보기](./docs/reference_ko-KR.md#상태-표시줄)

<p align="center"><sub>터미널 그림은 예시 프로젝트를 놓고 이전 릴리스의 LitGravity 코드가 직접 그린 것입니다. 실제 agy 세션을 녹화한 그림은 없습니다.</sub></p>

## 이런 일도 합니다

- **계획의 약한 곳 찾기.** `lit crucible plans/<이름>.md`는 계획이 실패하기 쉬운 원인과 그 원인이 있는 줄을 알려 줍니다. 작업이 시작된 뒤에는
  `CONTINUE`, `FIX`, `STOP` 중 하나로 답합니다.
- **막연한 생각 정리하기.** `lit interview <아이디어>`는 목표가 분명해질 때까지 질문하고, 정한 내용을 저장합니다.
- **아이디어 모으기.** `lit brainstorm <질문>`은 여러 방법에 점수를 매겨 몇 개로 추려 줍니다.
- **딱딱한 글 다듬기.** `lit humanize`는 한국어와 영어 글을 자연스럽게 고치고 사실은 그대로 둡니다.

[스킬 43개, 에이전트 11개, 훅 6개 모두 보기](./docs/reference_ko-KR.md#들어-있는-것) ·
[설치 화면](./docs/reference_ko-KR.md#설치-화면) ·
[물어보며 하는 실행](./docs/reference_ko-KR.md#실행이-보여-주는-화면)

### 확장

발표자료, 문서, 그림, 영상, 3D 장면은 따로 설치하는 스킬 17개가 만듭니다. [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills)에서
가져오며 일곱 묶음으로 나뉩니다. `lit deck` 뒤에 주제를 적으면 agy가 스킬을 설치할지 한 번 묻고, `y`라고 답하면 설치한 뒤 바로 만듭니다.

<p align="center"><img src="./docs/assets/litgravity/showcase/deck-themes.webp" width="820" alt="물류 플랫폼을 다룬 같은 한국어 덱을 네 가지 톤으로 그린 그림. 호박색 연도가 있는 어두운 표지, KPI 네 개가 있는 남색 표지, 크림 바탕의 코발트 표지, 청록 표지가 있고, 각 표지 아래에 월별 화물 막대 차트와 요점 두 줄, 데이터 표가 있는 차트 슬라이드가 있습니다." /></p>

<p align="center"><img src="./docs/assets/litgravity/showcase/pid-reactor-feed.webp" width="265" alt="기기를 실제 모양대로 그린 반응기 공급 계통 P&amp;ID. 원료 탱크 TK-101, 펌프 P-101, 가열기 E-101, 교반 반응기 R-101, 제어 밸브 TV-201과 LV-101, 안전 밸브 PSV-101, 범례와 표제란이 있습니다." /> <img src="./docs/assets/litgravity/showcase/3d-lab-rig.webp" width="265" alt="가스 하이드레이트 실험 장치를 실사처럼 렌더한 그림. 빨간 가스 실린더, 시린지 펌프와 가스 크로마토그래프, 유리 수조 속 뷰 셀이 놓인 실험대가 있고, 검은 호스 두 가닥으로 수조에 연결한 칠러가 있습니다." /> <img src="./docs/assets/litgravity/showcase/motion-film.webp" width="265" alt="어두운 한 가지 스타일로 된 12초 영상의 네 장면. 작게 시작해서 끝까지 옆에 그려지는 고리, One clock for every frame 옆의 막대 차트, 한 화면에 한 가지 생각 옆의 점을 잇는 선, Same house, every film 위의 청록과 호박색 타일." /><br /><sub><code>lit-pptx</code>로 만든 같은 발표자료의 네 가지 스타일, <code>lit-schematic</code>으로 그린 공정도, <code>3d-plant</code>가 그런 도면으로 만든 3D 렌더, <code>lit-typographic-motion</code>으로 만든 영상입니다. 공정도와 렌더는 스킬 팩에 든 예시입니다.</sub></p>

| 묶음 | 만드는 것 |
| --- | --- |
| `decks` | 파워포인트 발표자료 |
| `documents` | 워드 보고서, 제안서, 원고 |
| `sheets` | 수식이 살아 있는 엑셀 파일 |
| `figures` | 다이어그램, 공정도(P&ID), 데이터 그래프 |
| `design` | 웹 화면, 다 만든 화면의 시각 검사 |
| `video-covers` | 짧은 영상과 README 커버 |
| `3dscenes` | 3D 장면, 렌더, 웹 뷰어. 렌더링에 필요한 Blender는 직접 설치해야 합니다 |

3D 스킬에는 `lit`으로 부르는 말이 없습니다. 설치할 때 확장에 예라고 답하거나
`npx @litfamily/litgravity@latest extensions install --family 3dscenes`를 실행하세요.
[스킬 이름 전체, 직접 설치하기, 업데이트, 제거](./docs/reference_ko-KR.md#확장)

### Tern 앱을 쓴다면

[Tern](https://docs.stencil.so/tern/)은 `agy`를 자기 채팅창에서 여는 터미널 앱입니다. 그 창에는 agy의 상태 표시줄이 나올 자리가 없어서, LitGravity가
채팅 안에 카드를 넣어 줍니다. 입력칸 위에는 지금 단계와 계획, 내 답을 기다리는 일이 나옵니다. 아래에는 모델, 컨텍스트, 한도, 마지막에 한 말이
나옵니다. Tern의 옆쪽 탭 아래에는 agy 채팅이 모두 목록으로 나오고, 기다리는 채팅이 무엇을 묻는지도 보입니다.

macOS, Linux, Windows에서 설치기가 Tern을 찾으면 카드를 넣을지 묻습니다. 직접 넣으려면 `npx @litfamily/litgravity@latest tern install`, 빼려면
`npx @litfamily/litgravity@latest tern remove`를 실행하세요. [Tern 카드 자세히, WSL에서 쓰는 법](./docs/reference_ko-KR.md#tern의-lit-카드)

<a id="지금-agy가-막아-두는-것"></a><a id="지금-agy에서-아직-안-되는-것"></a>

## 알아 둘 한계

- **agy는 여전히 틀릴 수 있습니다.** LitGravity는 테스트하고 보고하게 만들 뿐입니다. 결과를 쓰기 전에 보고를 읽어 보세요.
- **LitGravity는 명령이나 파일 쓰기를 미리 막지 못합니다.** 잃으면 안 되는 것이 있거나 푸시가 나가면 곤란한 프로젝트라면 곁에서 지켜보고 백업을 따로
  두세요.
- **사본에 들어가지 않는 파일이 있습니다.** `.env` 파일, 키, `node_modules`, 5 MB가 넘는 파일입니다. 500 MB나 파일 50,000개를 넘는 프로젝트에서는
  가장 큰 폴더도 빠집니다. 그 안의 변경은 되돌릴 수 없어서 폴더 이름을 알려 줍니다.
- **LitGravity의 말은 모델이 옮겨 줍니다.** 보고서와 `lit now`의 답은 agy의 답변으로 나옵니다.
- **스크립트는 중간에 끝날 수 있습니다.** 계정의 권한 설정에 따라 `agy -p`의 명령이나 쓰기가 거부될 수 있고, 그러면 실행이 거기서 끝납니다.
- **터미널에서 쓰도록 만들었습니다.** Antigravity 편집기, 웹, 휴대폰에서는 아직 확인하지 않았습니다.

[한계 전체와 확인한 내용](./docs/reference_ko-KR.md#지금-agy가-막아-두는-것-자세히)

## 점검, 업데이트, 제거

```bash
npx @litfamily/litgravity@latest doctor
```

문제가 없으면 `doctor`가 `LitGravity: ready`로 끝납니다. 새 릴리스를 받으려면 `npx @litfamily/litgravity@latest update`를 실행하고 "Install"에서
다시 `y`를 누르세요. 새 릴리스가 나오면 새 대화가 시작될 때 agy에게 알려 주고, 언제 받을지는 직접 정합니다. LitGravity를 빼려면
`npx @litfamily/litgravity@latest uninstall`을 실행하고 `y`라고 답하세요. 프로젝트에 남긴 계획과 메모는 그대로 있습니다.

## 더 알아보기

| 문서 | 내용 |
| --- | --- |
| [설치, 자세히](./docs/reference_ko-KR.md#설치-자세히) | 모든 질문과 옵션, 파일이 놓이는 곳, 프로젝트 하나에만 설치하기 |
| [모든 명령과 쓰는 곳](./docs/reference_ko-KR.md#모든-명령과-쓰는-곳) | 명령 목록과 각 부분이 디스크에 남기는 것 |
| [lit 한 턴이 도는 방식](./docs/reference_ko-KR.md#lit-한-턴이-도는-방식) | 훅마다 하는 일, 그림과 함께 |
| [자동 실행과 미뤄 둔 단계](./docs/reference_ko-KR.md#자동-실행과-미뤄-둔-단계) | 긴 실행, 건너뛴 단계, 그것을 처리하는 답 |
| [릴리스 기록](./CHANGELOG.md) | 버전별로 바뀐 것 (영어) |

## LitFamily

LitGravity는 여덟 형제 중 하나입니다. LitFamily 제품은 저마다 자기 코딩 에이전트에 맞춰 만들었고 따로 움직이니, 쓰는 것 하나만
설치하면 됩니다. [LitClaude](https://github.com/wjgoarxiv/litclaude), [LitHermes](https://github.com/wjgoarxiv/lithermes),
[LitCodex](https://github.com/wjgoarxiv/litcodex), [LitOpenCode](https://github.com/wjgoarxiv/litopencode),
[LitGrok](https://github.com/wjgoarxiv/litgrok), [LitMuse](https://github.com/wjgoarxiv/litmuse), LitGravity, [LitPi](https://github.com/wjgoarxiv/litpi)(pi와 oh-my-pi용)가 있고,
[LitFamily 페이지](https://github.com/wjgoarxiv/litfamily)에서 나란히 볼 수 있습니다.

같은 프로젝트를 두 번 설명하는 수고를 LitGravity가 덜어 줬다면, GitHub 스타 하나가 다른 agy 사용자가 이 프로젝트를 찾는 데 도움이 됩니다. 질문과
버그 신고는 [이슈 페이지](https://github.com/wjgoarxiv/litgravity/issues)에 남겨 주세요.

LitGravity는 [MIT 라이선스](./LICENSE)로 배포합니다. 독립 프로젝트이며 Google과 제휴하거나 Google의 보증을 받은 프로젝트가 아닙니다.
LitGravity와 LitFamily라는 이름과 로고에는 [상표 정책](./TRADEMARK.md)이 적용됩니다.
