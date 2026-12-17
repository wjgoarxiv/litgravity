import test from 'node:test';
import assert from 'node:assert/strict';
import { asksToPause } from '../plugin/hooks/lib/continuation.mjs';

// A pause switches the start-work driver and the goal hold off for the turn, so only a request to pause may count.
const PAUSES = [
  'stop', 'lit stop', 'lit pause', 'lit cancel', 'Stop.', 'please stop', 'lit please stop now', 'stop the run', 'ok, stop', 'no, wait', 'wait, stop',
  'wait, that is the wrong file', 'lit wait a minute', 'can you stop?', "let's stop here", 'stop until I get back', 'stop and tell me where you are',
  'lit continue, but pause for now', 'lit continue but stop after row 3', 'lit start plans/x.md and stop after row 2', 'lit finish row 2, then stop',
  'That looks wrong. Stop.', "that's enough, stop", 'that’s enough, stop', 'stop, cancel the deploy',
  '멈춰', 'lit 멈춰줘', '여기서 멈춰 주세요', '여기서 중단해줘', '그만', '오늘은 그만하자', '잠깐만', '잠깐만 기다려줘', '일시정지', '취소', '작업 취소해줘',
  '계속하지 말고 멈춰줘', 'lit 3번 행까지만 하고 멈춰줘', 'lit 3번 행 끝내고 멈춰줘', 'lit 계속해, 근데 여기서 멈춰줘', '그건 아닌 것 같아. 멈춰.',
];
const TASKS = [
  'lit add a cancel button', "lit start plans/x.md and don't stop until done", "Don't stop until done", 'never stop', 'do not pause',
  'lit fix the crash when I press stop', 'lit stop the server from crashing on boot', 'lit wait for the API response before rendering',
  'lit cancel the request on unmount', 'lit pause the video on blur', 'lit support start, stop, pause', 'lit add play, pause, and cancel',
  'stop, pause and cancel need icons', 'lit pause and resume support for downloads', 'lit cancel and retry buttons overlap', 'lit toggle between start and stop',
  'lit if a test fails, stop here', 'lit make the worker halt on SIGTERM', 'lit the button says "Stop."', 'lit buttons:\nSave\nCancel',
  'lit 취소 버튼 추가해줘', '멈추지 말고 끝까지 해줘', 'lit 중단하지 말고 계속해', '결제 취소 기능 고쳐줘', 'lit 일시정지 버튼이 안 눌려', '잠깐 뜨는 토스트 고쳐줘',
  'lit 앱이 자꾸 멈춰', 'lit 화면이 멈춰요', 'lit 주문 취소해줘 버튼 문구 바꿔줘', 'lit 시작, 정지, 취소', 'lit 테스트가 실패하면, 멈춰줘', 'lit 그만두기 메뉴 추가',
  '', undefined,
];

test('a request to pause is read as one, in English and Korean', () => {
  assert.deepEqual(PAUSES.filter((p) => !asksToPause(p)), []);
});

test('a task that only holds the word is no pause, in English and Korean', () => {
  assert.deepEqual(TASKS.filter((p) => asksToPause(p)), []);
});

test('a long pasted prompt is read in bounded time', () => {
  const started = Date.now();
  for (const unit of ['여기까지 ', '3번 행 하고 ', 'please ok, ', 'stop, ', '작업 ']) asksToPause(unit.repeat(5000));
  assert.ok(Date.now() - started < 2000);
});
