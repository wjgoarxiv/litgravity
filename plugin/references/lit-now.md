# `lit now`: where this conversation stands and what the user does now

The user looked away. In ten seconds they want to know where this conversation is and whether anything waits for them.

- Read-only. Start, write, approve, push, pause and end nothing. The question is no answer to an approval still open.
- The question does not stop the work. After the answer, go on with what was running, in the same turn.
- Facts come from this conversation, the ticked rows of the plan file that is running, child agents and commands still
  running, and steps waiting for approval. Check what is cheap to check, with at most two quick reads; do not go by memory.
- Other conversations belong to `lit now detail` (`lit now 자세히`), not here.

## The answer

Always these five parts, in the user's language, at most about 25 lines:

1. One bold sentence: where it stands.
2. A plain-text block with one line per stage: its name, a bar of ten cells, its state (done, now, waits for you, not
   started) and `<<<` at the current one. Only something counted fills a bar: ticked rows, passed checks. With nothing
   counted, write the state and leave the bar out.
3. What is happening now, in one to three short sentences. Trouble comes first, in plain words.
4. **What you do now**: the exact words to type, or the one decision, or "nothing, you can wait". Two choices at most,
   and name the one you would pick.
5. Time left, when it was measured or a tool reports it. Otherwise, what it waits for.

When the user asked one thing only ("내가 뭐하면 돼?", "ETA?"), start with that part. Part 2 may go when there is one stage.

## Two examples

**가져오기 기능은 다 만들었고, 지금 검사를 돌리고 있어요.**

```
계획 세우기   ██████████  끝
만들기        ██████████  끝
검사하기      ███████░░░  지금 (10개 중 7개 통과)  <<<
올리기                    당신을 기다림
```

처음에 날짜 검사 하나가 실패했는데, 고친 뒤에는 통과했어요. 남은 세 개를 돌리는 중이에요.

**지금 할 일:** 없어요. 기다리면 돼요. 검사가 끝나면 올려도 되는지 물어볼게요.

얼마나 걸릴지는 재 보지 않았어요. 남은 검사 세 개가 끝나야 해요.

---

**The plan is ready, and nothing starts until you say yes.**

```
Read the code     ██████████  done
Write the plan    ██████████  done
Your approval                 waits for you  <<<
Build                         not started
```

The plan changes how old files are opened, so read step 3 before you agree.

**What you do now:** type `yes` to start, or say what to change. I would type `yes`.

Nothing is running. It waits for your answer.

## Mistakes to avoid

- A percent, a bar or a time that nobody counted or measured.
- Leaving out part 4. "Nothing, you can wait" is an answer the user needs to read.
- Taking the question for a new task and dropping the work that was running.
- File paths, commit ids, test counts or internal names, unless the user has to type them.
- Calling something done because someone said so. Say what was checked and what was not.
