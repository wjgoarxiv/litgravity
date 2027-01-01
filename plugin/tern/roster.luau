-- The list in the sidebar as facts: every agy chat of the window with the helpers it sent out. What Tern itself knows of a
-- chat (it asks, it rests) goes before the chat's file, because a turn that was broken off may tell no hook.
local facts = require("./facts")

local MOST = 6 -- helpers under one chat; the others become "+N more"
local FIRST = { ask = 1, failed = 2, done = 3, work = 4, rest = 5 }
local NEEDS = 3 -- up to here a chat needs the user
local LETTERS = 80 -- of a question
local CLOSING = 400 -- bytes at the end of an answer in which its question is looked for
local FULL = 80 -- percent of the context from which on a chat says so

--- The title Tern gives a chat, or its folder while that is only the command that began it.
local function name(info): string
	local title = if info.title ~= "" then info.title else nil
	if title and not string.match(title, "^agy%f[%W]") and not string.match(title, "^/%S*/agy%f[%W]") then
		return title
	end
	return string.match(info.cwd or "", "([^/\\]+)[/\\]*$") or title or "agy"
end

--- The last question near the end of an answer, in one line and without its Markdown marks.
local function question(answer: string?): string?
	if not answer then
		return nil
	end
	local text = string.gsub(string.gsub(string.sub(answer, -4000), "%*%*", ""), "[`\r]", "")
	text = string.gsub(string.gsub(text, "([%.!%?])%s+", "%1\n"), "？", "?\n")
	local parts, passed = string.split(string.gsub(text, "。", "。\n"), "\n"), 0
	for k = #parts, 1, -1 do
		local asked = string.match(parts[k], "^[%s>#%*_%-]*(.-%?)[%s%*_%)\"']*$")
		if asked then
			local size = utf8.len(asked)
			if not size then
				return nil
			end
			return if size > LETTERS then string.sub(asked, 1, utf8.offset(asked, LETTERS) - 1) .. "…" else asked
		end
		passed += #parts[k]
		if passed > CLOSING then
			return nil
		end
	end
	return nil
end

--- One chat. `from` are the facts of its file. `tern` is what Tern knows of it: its `state`, its last `answer`, the `percent`
--- of its context, and the `mark` this list keeps: how its last turn ended while its tab was not in front, or since when it asks.
local function chat(info, from: { [string]: any }, tern: { [string]: any }, now: number): { [string]: any }
	local helpers, working = {}, 0
	for k, one in from.crew do
		local works = facts.works(one, now)
		working += if works then 1 else 0
		if k <= MOST then
			helpers[k] = {
				id = one.id,
				name = one.name,
				task = one.task,
				works = works,
				tool = if works then one.tool else nil,
				time = if works and one.at then facts.minutes(one.at, now) or "<1m" else nil,
			}
		end
	end
	local state, mark = tern.state, tern.mark
	local busy = if state then state == "working" else from.live
	-- A turn that was broken off left its times in the file; they say nothing about now, but its helpers go on.
	local whose = if busy == from.live then facts.whose(from, now) elseif working > 0 then "helpers still work" else nil
	local goes_on = working > 0 or (not from.live and from.idle == false)
	local ended = if mark and mark.how ~= "ask" then mark.how else nil
	local mood = if state == "waiting_input" or (from.waiting and not busy) then "ask" elseif busy or goes_on then "work" else ended or "rest"
	local says, at = nil, if mark then mark.at else nil
	if mood == "ask" then
		-- What the user must type for a parked step goes before any question. While the turn goes on the last answer is an old one.
		local typed = from.waiting and string.find(from.waiting, "`lit ", 1, true)
		local asked = if typed or from.live then nil else question(tern.answer)
		says = string.gsub(asked or from.waiting or "it asks you something", "`", "")
		at = if mark and mark.how == "ask" then mark.at elseif state == "waiting_input" then now else from.at // 1000
	elseif mood == "failed" then
		says = "its last turn failed"
	elseif mood == "work" and not busy then
		says = whose
	elseif from.title ~= "ready" then
		says = (if from.look == "idle" then "" else string.lower(from.state) .. " · ") .. from.title
	end
	return {
		pane = info.pane,
		name = name(info),
		mood = mood,
		says = says,
		usual = if busy and mood == "work" then whose else nil,
		count = if from.total then string.format("%d/%d", from.done, from.total) else nil,
		blocked = if from.blocked then from.blocked .. " blocked" else nil,
		at = if FIRST[mood] <= NEEDS then at else nil,
		time = if FIRST[mood] <= NEEDS and at then facts.minutes(at, now) or "<1m" else nil,
		full = if tern.percent and tern.percent >= FULL then tern.percent .. "%" else nil,
		helpers = helpers,
		more = math.max(0, #from.crew - MOST),
		working = working,
		quiet = mood ~= "ask" and mood ~= "work" and from.idle == true, -- agy said that nothing runs
	}
end

--- Who waits for the user stands first, the longest wait on top; the rest keep the order of their panes.
local function sort(chats: { any }): { any }
	table.sort(chats, function(a, b)
		local one, other = FIRST[a.mood], FIRST[b.mood]
		if one ~= other then
			return one < other
		elseif one <= NEEDS and a.at ~= b.at then
			return (a.at or 0) < (b.at or 0)
		end
		return a.pane < b.pane
	end)
	return chats
end

--- The pane to go to next: the first sorted chat in need after the one in front, round and round. Nil when none is.
local function next_in_need(chats: { any }): number?
	local need, here = {}, 0
	for _, one in chats do
		if FIRST[one.mood] <= NEEDS then
			table.insert(need, one.pane)
			here = if one.here then #need else here
		end
	end
	return need[here % math.max(1, #need) + 1]
end

return { chat = chat, sort = sort, next_in_need = next_in_need }
