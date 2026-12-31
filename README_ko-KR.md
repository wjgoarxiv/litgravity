<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/cover-motion-still.webp" /><source media="(prefers-reduced-motion: no-preference)" srcset="./docs/assets/cover-motion.webp" /><img src="./docs/assets/cover.webp" width="100%" alt="LitFamily 커버: 노을빛 터미널 화면입니다. LitGravity의 모서리가 둥근 상태 카드가 단계 지도, 계획 게이지, 스킬 알약, 컨텍스트와 쿼터 게이지와 함께 화면을 두르고, 가운데는 픽셀 글자 LITFAMILY와 줄무늬 해가 채우며 여덟 제품 이름 줄에서 LITGRAVITY가 켜지고, 아래에서는 agy 프롬프트에 요청이 입력됩니다." /></picture></p>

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

<p align="center"><a href="#설치"><img src="./docs/assets/readme/icon-book.svg" width="16" alt="" /> 설치</a> &nbsp; <a href="#빠른-시작"><img src="./docs/assets/readme/icon-play.svg" width="16" alt="" /> 빠른 시작</a> &nbsp; <a href="#볼-수-있는-것">볼 수 있는 것</a> &nbsp; <a href="#지금-agy에서-아직-안-되는-것">agy의 한계</a> &nbsp; <a href="#점검-업데이트-제거"><img src="./docs/assets/readme/icon-shield.svg" width="16" alt="" /> 업데이트·제거</a> &nbsp; <a href="./docs/reference_ko-KR.md">참고 문서</a> &nbsp; <a href="./README.md">English</a></p>

<!-- demo-gif --><p align="center"><img src="./docs/assets/litgravity/demo-ignition-ko.webp" width="960" alt="LitGravity를 쓰는 agy 세션의 무음 반복 영상이며, 여덟 단계마다 자막이 붙습니다. 프롬프트 &quot;lit --shout 플래그가 대문자로 출력되게 고치고, 테스트도 같이 만들어 줘&quot;를 보내면 상태 카드가 lit-loop IGNITED를 말하고 PIN에서 RECORD까지의 지도를 그립니다. 목표가 기준 0/1로 정해지고, 에이전트가 질문하면 카드가 호박색 YOUR TURN으로 바뀝니다. 답한 뒤에는 증거 파일이 하나 생길 때마다 한 칸씩 체크됩니다. 새 테스트가 RED에서 실패하고 GREEN에서 통과하며, node greet.js --shout Ada가 HELLO, ADA!를 출력하고, lit-verifier가 기준을 확인합니다. 카드는 모든 칸이 체크된 채 DONE으로 끝납니다." /></p>

위 영상은 agy에서 요청 하나가 지나가는 모습입니다. 상태 카드가 어떤 방식으로 일하는지와 진행 단계를 보여 주고, agy가 무언가 물으면 호박색으로 바뀌며, 작업이 증거를 하나 남길 때마다 한 칸씩 체크합니다.

<p align="center"><sub>상태 카드는 LitGravity가 직접 만든 출력이고, 그 주변의 agy 화면은 다시 그린 것입니다. 마지막 장면은 20초 뒤입니다.</sub></p>

## 설치

Node.js 20 이상과, 한 번 로그인해 둔 Antigravity CLI가 있으면 됩니다. 아무 폴더에서나 실행하세요.

```bash
npx @litfamily/litgravity@latest install
```

설치기는 짧은 질문을 최대 네 개(이 컴퓨터에 Tern 터미널이 있으면 다섯 개) 하고, 복사하기 전에 쓸 위치를 모두 보여 줍니다. 질문은 컨텍스트가 몇 퍼센트일 때 인계 메모를 쓸지(방향키로 숫자를 고르며, 처음에는 꺼져 있고 40에서 시작하면 무난합니다), 설치할지, agy가 읽을 짧은 LitGravity 규칙 파일을 넣을지, 확장 묶음을 더할지, Tern에 카드를 넣을지입니다. 첫 질문 말고는 Enter를 치면 모두 '아니요'입니다. 설치할지 묻는 질문도 그러니 꼭 `y`를 누르세요. 명령 끝에 `--status-line`을 붙이면 아래 그림에 나오는 상태 카드도 켜집니다. agy가 열려 있었다면 종료했다가 다시 시작하세요.

먼저 보고 싶다면 `--dry-run`을 붙이세요. 같은 계획을 보여 주고 아무것도 쓰지 않습니다. 프로젝트 하나에만 설치하는 방법을 비롯한 [모든 설치 옵션](./docs/reference_ko-KR.md#설치-자세히)은 참고 문서에 있습니다.

코딩 에이전트에게 맡기고 싶다면 [이 설치 프롬프트](./docs/reference_ko-KR.md#코딩-에이전트에게-설치-맡기기)를 붙여 넣으세요. 무엇이 바뀌는지 먼저 보여 주고, 좋다고 답할 때까지 기다립니다.

## 빠른 시작

프로젝트에서 agy를 열고 평소처럼 부탁하세요. 앞이나 끝에 `lit`만 붙이면 됩니다.

```text
lit src/dates.js의 날짜 파싱 버그를 테스트와 함께 고쳐줘
```

답은 `🔥 LIT IGNITED · lit-loop`로 시작합니다. agy는 실패하는 테스트를 쓰고, 버그를 고치고, 테스트를 다시 돌린 뒤 무엇을 확인했고 무엇을 확인하지 못했는지 알려 줍니다. 프로젝트에 테스트 명령이 있으면 첫 답장에서 목표도 하나 제안합니다. `yes`라고 답하면 붙여 넣을 `/goal` 한 줄을 주고, 답하지 않아도 작업은 이어집니다.

돌아가는 작업을 멈추려면 `멈춰`라고 치세요. 하루를 마칠 때 `lit handoff`라고 치면 결정한 것과 다음 할 일을 저장하고, 같은 폴더에서 여는 다음 대화가 그 기록으로 시작합니다. 다음에 돌아왔을 때나 흐름을 놓쳤을 때 `lit now`라고 치면 지금 어디까지 왔고 내가 할 일이 무엇인지 알려 줍니다.

`lit`을 붙이지 않은 프롬프트는 평소의 agy 그대로 처리됩니다. 예외가 두 가지 있습니다. "현재 상황은?"이나 "내가 뭐하면 돼?"처럼 상황만 묻는 메시지에는 `lit now`와 같은 답이 나옵니다. 설치한 확장에 맞는 스킬이 있는 요청이면 agy에게 그 스킬이 있다고 알려 줍니다.

## 이렇게 입력합니다

대부분은 `lit <할 일>`이면 충분합니다. 큰 일은 한 단계씩 나아가세요. 각 단계가 남긴 파일을 다음 단계가 읽습니다.

| 하고 싶은 일 | 입력 | 얻는 것 |
| --- | --- | --- |
| 일을 끝내고 확인까지 | `lit <할 일>` | 실패하는 테스트, 수정, 확인, 짧은 보고 |
| 만들기 전에 계획부터 | `lit plan <할 일>` | `plans/`에 쓴 계획과 승인을 묻는 질문 |
| 계획을 혼자 돌게 두기 | 그 질문에 `yes` | 계획 전체를 처리한 뒤 보고서 하나 |
| 실행 전이나 도중에 계획 점검하기 | `lit crucible plans/<이름>.md` | 시작 전에는 실패하기 쉬운 원인과 그 원인이 있는 행, 도는 중에는 `CONTINUE`, `FIX`, `STOP` 중 하나의 답 |
| 막연한 생각 정리하기 | `lit interview <아이디어>` | 목표가 분명해질 때까지 이어지는 질문, 그다음 저장된 명세 |
| 한 일을 검토받기 | `lit review` | 다섯 갈래의 검토, 문제부터 |
| 궁금한 것 조사하기 | `lit research <질문>` | 출처가 달린 답 |
| 오늘은 여기까지 | `lit handoff` | 결정한 것과 다음 할 일을 적은 파일 |
| 지금 상황 보기 | `lit now` | 끝난 일, 돌아가는 일, 지금 내가 할 일. 새 대화에서는 최근 대화들을 모은 카드 |

[`lit`을 입력하는 모든 방법](./docs/reference_ko-KR.md#lit을-입력하는-모든-방법) · [모든 설정](./docs/reference_ko-KR.md#설정과-작은-명령)

## 볼 수 있는 것

여기 터미널 그림은 모두 지어낸 프로젝트를 두고 LitGravity 코드가 직접 그린 것입니다.

**일하는 동안에는** 프롬프트 아래의 상태 카드가 지금 단계, 옆에서 도는 도우미, 컨텍스트와 사용 한도를 얼마나 썼는지 보여 줍니다. 답을 기다릴 때는 호박색으로 바뀝니다.

<table>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/card-lanes.webp" width="860" alt="도우미 레인 세 개 lit-executor, qa-runner, lit-verifier가 모두 실행 중이고 그중 둘은 단계 수가 적혀 있는 상태 카드. 위쪽은 GREEN 단계의 lit-loop입니다." /><br /><b>상태 카드</b> · 도우미 셋과 함께 도는 실행</td></tr>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/card-states.webp" width="860" alt="상태 카드 두 장을 위아래로 쌓은 그림. 위쪽은 호박색이고 모서리에 YOUR TURN이 있으며 기다리는 질문과 기준 1/2가 보입니다. 아래쪽은 PIN, RED, GREEN, VERIFY, REVIEW, RECORD가 모두 체크되어 있고 모서리에 DONE이 있습니다." /><br /><b>YOUR TURN과 DONE</b> · 답을 기다릴 때, 그리고 모든 단계가 끝났을 때</td></tr>
</table>

**Tern 앱을 쓴다면** 상태 카드를 채팅 안에서 볼 수 있습니다. Tern에서 `agy`를 실행하면 Tern의 채팅창이 열려서 원래 상태 카드가 나올 자리가 없습니다. 그래서 LitGravity가 입력칸 위에는 지금 단계와 계획, 답을 기다리는 일을, 아래에는 모델, 컨텍스트, 한도, 마지막에 한 말을 넣어 줍니다. Tern의 옆쪽 탭 아래에는 agy 채팅과 도우미가 모두 목록으로 나오고, 어느 채팅이 답을 기다리는지도 보입니다. macOS, Linux, Windows 모두 설치기가 Tern을 찾으면 카드를 넣을지 한 번 묻고, 기본값은 아니요입니다. Tern을 나중에 깔았다면 다음번 `install`이나 `update` 때 물어봅니다. 직접 넣으려면 `npx @litfamily/litgravity tern install`, 빼려면 `npx @litfamily/litgravity tern remove`를 실행하세요. Windows용 Tern에서 WSL을 쓰고 WSL 안에도 Tern을 설치했다면, 넣는 명령을 WSL에서 실행하세요. 두 Tern에 모두 카드가 들어갑니다. [Tern 카드 자세히](./docs/reference_ko-KR.md#tern의-lit-카드)

**긴 작업이 끝나면** 보고서 하나가 나옵니다. 끝낸 것, 막힌 것과 그 이유, 건너뛴 것, 파일을 되돌리는 명령이 들어 있습니다. 훅이 이 글을 모델에게 건네고, 모델이 그대로 옮겨 보여 줍니다.

<table>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/run-end-report.webp" width="860" alt="터치 없는 종료 보고서. 계획은 4행 중 3행이 끝나고 4행은 BLOCKED로 남으며, 건너뛴 단계 둘(git push와 npm publish, 둘 다 실행되지 않음)이 거부 규칙과 함께 적히고, restore.mjs 명령이 든 복원 지점 줄과 아무것도 답을 기다리지 않는다는 마지막 줄이 붙습니다." /><br /><b>start-work</b> · 실행이 끝날 때의 보고서</td></tr>
</table>

**어디까지 했는지 잊었을 때는** `lit now`를 치면 됩니다. 일이 어디까지 왔는지, 지금 내가 할 일이 무엇인지 알려 줍니다. 새 대화에서는 최근 대화들을 모은 짧은 카드가 나오고, `lit now 자세히`는 전체 보드를 보여 줍니다. `lit adhd`도 똑같습니다.

더 많은 화면: [설치기](./docs/reference_ko-KR.md#설치-화면), [상태 카드 자세히](./docs/reference_ko-KR.md#상태-표시줄), [물어보며 하는 실행](./docs/reference_ko-KR.md#실행이-보여-주는-화면), [최근 대화들을 모은 카드](./docs/reference_ko-KR.md#지금-상황-보기)

## 자리를 비워도 이어집니다

`lit plan <할 일>`로 계획을 쓰고 `yes`라고 답하세요. LitGravity가 프로젝트 파일의 사본을 먼저 저장하고, agy는 아무것도 묻지 않고 계획을 끝까지 처리합니다. push, 태그, 배포, 버전 올리기, 비밀 정보, 프로젝트 밖에 쓰는 일, 계획이 정하지 않은 브랜치에 커밋하는 일은 하지 말라고 지시해 둡니다. 그런 단계는 직접 실행할 수 있게 보고서에 적어 줍니다.

결과가 마음에 들지 않으면 보고서에 적힌 복원 명령을 실행하세요. 저장해 둔 내용으로 파일이 돌아가므로, 실행 뒤에 직접 고친 것이 있다면 먼저 따로 복사해 두세요. `.env` 파일, 키, `node_modules`, 5 MB가 넘는 파일은 사본에 들어가지 않습니다. git이 없거나 사본을 저장하지 못하면 그 사실을 한 번 알리고, 위험한 단계는 모아 두었다가 물어봅니다.

이런 단계를 매번 직접 정하고 싶다면 `npx @litfamily/litgravity config autonomy ask`를 실행하세요. [실행이 움직이는 방식](./docs/reference_ko-KR.md#자리를-비운-사이-끝나는-start-work)

<a id="지금-agy가-막아-두는-것"></a>

## 지금 agy에서 아직 안 되는 것

agy에는 명령이나 파일 쓰기가 일어나기 전에 플러그인이 안전하게 멈출 방법이 없습니다. 하지 말아야 할 단계의 목록은 모델이 따르는 지시이고, 저장해 둔 사본이 안전망입니다. 잃으면 안 되는 것이 있는 프로젝트라면 곁에서 지켜보거나 백업을 따로 두세요.

플러그인은 긴 대화를 줄이거나 프롬프트를 대신 입력할 수도 없습니다. 대화가 길어지면 같은 폴더에서 새 대화를 여세요. 가장 최근 기록으로 시작합니다. 스크립트에서 쓰는 `agy -p`는 계정의 권한 설정에 따라 명령이나 쓰기가 거부될 수 있고, 그러면 실행이 거기서 끝납니다. Antigravity 편집기, 웹, 휴대폰에서는 아직 확인하지 않았습니다.

[한계 전체와 확인한 내용](./docs/reference_ko-KR.md#지금-agy가-막아-두는-것-자세히)

## 확장

발표자료, 워드 보고서, 엑셀, 그림, 웹 화면, 짧은 영상, 3D 장면은 [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills)에 있는 스킬 17개가 만듭니다. 미리 준비할 것은 없습니다. `lit deck` 뒤에 주제를 적으면 agy가 스킬을 설치할지 한 번 묻고, `y`라고 답하면 설치한 뒤 바로 만듭니다. 3D 스킬 7개에는 `lit` 낱말이 없으니, `install` 끝의 확장 묶음 y/N에서 더하거나 `npx @litfamily/litgravity extensions install --family 3dscenes`로 설치합니다.

<table>
<tr>
<td width="25%" valign="top"><img src="./docs/assets/litgravity/showcase/deck-themes.webp" width="210" alt="물류 플랫폼을 다룬 같은 한국어 덱을 네 가지 톤으로 그린 그림. 호박색 연도가 있는 어두운 표지, KPI 네 개가 있는 남색 표지, 크림 바탕의 코발트 표지, 청록 표지가 있고, 각 표지 아래에 월별 화물 막대 차트와 요점 두 줄, 데이터 표가 있는 차트 슬라이드가 있습니다." /><br /><code>lit-pptx</code></td>
<td width="25%" valign="top"><img src="./docs/assets/litgravity/showcase/pid-reactor-feed.webp" width="210" alt="기기를 실제 모양대로 그린 반응기 공급 계통 P&amp;ID. 원료 탱크 TK-101, 펌프 P-101, 가열기 E-101, 교반 반응기 R-101, 제어 밸브 TV-201과 LV-101, 안전 밸브 PSV-101, 범례와 표제란이 있습니다." /><br /><code>lit-schematic</code> · 팩의 예시</td>
<td width="25%" valign="top"><img src="./docs/assets/litgravity/showcase/3d-lab-rig.webp" width="210" alt="가스 하이드레이트 실험 장치를 실사처럼 렌더한 그림. 빨간 가스 실린더, 시린지 펌프와 가스 크로마토그래프, 유리 수조 속 뷰 셀이 놓인 실험대가 있고, 검은 호스 두 가닥으로 수조에 연결한 칠러가 있습니다." /><br /><code>3d-plant</code> · P&amp;ID로 제작, 팩의 예시</td>
<td width="25%" valign="top"><img src="./docs/assets/litgravity/showcase/motion-film.webp" width="210" alt="어두운 한 가지 스타일로 된 12초 영상의 네 장면. 작게 시작해서 끝까지 옆에 그려지는 고리, One clock for every frame 옆의 막대 차트, 한 화면에 한 가지 생각 옆의 점을 잇는 선, Same house, every film 위의 청록과 호박색 타일." /><br /><code>lit-typographic-motion</code></td>
</tr>
</table>

| 묶음 | 만드는 것 | 스킬 |
| --- | --- | --- |
| `decks` | 파워포인트 발표자료 | `lit-pptx` |
| `documents` | 워드 보고서, 제안서, 원고 | `lit-docx` |
| `sheets` | 수식이 살아 있는 엑셀 파일 | `lit-xlsx` |
| `figures` | 다이어그램, P&ID와 단면도, 논문용 그림 | `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization` |
| `design` | 웹 화면, 다 만든 화면의 시각 검사 | `frontend-ui-ux`, `visual-qa` |
| `video-covers` | 짧은 영상과 README 커버 | `lit-typographic-motion`, `readme-studio` |
| `3dscenes` | 3D 장면, 렌더, 웹 뷰어(렌더에는 Blender가 필요하며 설치하지 않습니다) | `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant` |

[직접 설치하기, 업데이트, 제거](./docs/reference_ko-KR.md#확장)

## 점검, 업데이트, 제거

```bash
npx @litfamily/litgravity@latest doctor      # 모두 제자리에 있는지 확인
npx @litfamily/litgravity@latest update      # 최신 버전 받기
npx @litfamily/litgravity@latest uninstall   # LitGravity가 넣은 것 빼기
```

문제가 없으면 `doctor`가 `LitGravity: ready`로 끝납니다. 새 버전이 나오면 새 대화가 시작될 때 agy에게 알려 주지만 저절로 설치하지는 않으니, `update`는 직접 실행하세요. `uninstall`은 프로젝트에 남긴 계획과 기록을 그대로 둡니다.

## 더 알아보기

| 문서 | 내용 |
| --- | --- |
| [설치, 자세히](./docs/reference_ko-KR.md#설치-자세히) | 모든 옵션, 파일이 놓이는 곳, 프로젝트 하나에만 설치하기 |
| [모든 명령과 쓰는 곳](./docs/reference_ko-KR.md#모든-명령과-쓰는-곳) | 명령 목록과 각 부분이 디스크에 남기는 것 |
| [들어 있는 것](./docs/reference_ko-KR.md#들어-있는-것) | 스킬 43개, 에이전트 11개, 훅 6개 |
| [lit 한 턴이 도는 방식](./docs/reference_ko-KR.md#lit-한-턴이-도는-방식) | 훅마다 하는 일, 그림과 함께 |
| [자동 실행과 미뤄 둔 단계](./docs/reference_ko-KR.md#자동-실행과-미뤄-둔-단계) | 긴 실행, 건너뛴 단계, 그것을 처리하는 답 |
| [릴리스 기록](./CHANGELOG.md) | 버전별 변경 (영어) |

## LitFamily

LitGravity는 여덟 형제 중 하나입니다. LitFamily 제품은 저마다 자기 코딩 에이전트에 맞춰 만들었고 따로 움직이니, 쓰는 것 하나만 설치하면 됩니다. [LitClaude](https://github.com/wjgoarxiv/litclaude), [LitHermes](https://github.com/wjgoarxiv/lithermes), [LitCodex](https://github.com/wjgoarxiv/litcodex), [LitOpenCode](https://github.com/wjgoarxiv/litopencode), [LitGrok](https://github.com/wjgoarxiv/litgrok), [LitMuse](https://github.com/wjgoarxiv/litmuse), LitGravity, [LitPi](https://github.com/wjgoarxiv/litpi)(pi와 oh-my-pi용)가 있고, [LitFamily 페이지](https://github.com/wjgoarxiv/litfamily)에서 나란히 볼 수 있습니다.

LitGravity는 [MIT 라이선스](./LICENSE)로 배포하며, LitGravity와 LitFamily라는 이름과 로고는 [상표 정책](./TRADEMARK.md)을 따릅니다.
