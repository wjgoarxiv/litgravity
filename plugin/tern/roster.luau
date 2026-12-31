-- The list in the sidebar as facts: every agy chat of the window with the helpers it sent out. What Tern itself knows of a
-- chat (it asks, it rests) goes before the chat's file, because a turn that was broken off may tell no hook.
local facts = require("./facts")

local MOST = 6 -- helpers under one chat; the others become "+N more"
local FIRST = { ask = 1, failed = 2, done = 3, work = 4, rest = 5 }

--- The title Tern gives a chat, or its folder while that is only the command that began it.
local function name(info): string
	local title = if info.title ~= "" then info.title else nil
	if title and not string.match(title, "^agy%f[%W]") and not string.match(title, "^/%S*/agy%f[%W]") then
		return title
	end
	return string.match(info.cwd or "", "([^/\\]+)[/\\]*$") or title or "agy"
end

--- One chat. `from` are the facts of its file, `state` is Tern's word for it, `ended` how its last turn ended while its tab
--- was not in front.
local function chat(info, from: { [string]: any }, state: string?, ended: string?, now: number): { [string]: any }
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
	local busy = if state then state == "working" else from.live
	-- A turn that was broken off left its times in the file; they say nothing about now, but its helpers go on.
	local whose = if busy == from.live then facts.whose(from, now) elseif working > 0 then "helpers still work" else nil
	local goes_on = working > 0 or (not from.live and from.idle == false)
	local mood = if state == "waiting_input" or (from.waiting and not busy) then "ask" elseif busy or goes_on then "work" else ended or "rest"
	local says = nil
	if mood == "ask" then
		says = string.gsub(from.waiting or "it asks you something", "`", "")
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
		helpers = helpers,
		more = math.max(0, #from.crew - MOST),
		working = working,
		quiet = mood ~= "ask" and mood ~= "work" and from.idle == true, -- agy said that nothing runs
	}
end

--- Who waits for the user stands first; the rest keep the order of their panes.
local function sort(chats: { any }): { any }
	table.sort(chats, function(a, b)
		local one, other = FIRST[a.mood], FIRST[b.mood]
		if one ~= other then
			return one < other
		end
		return a.pane < b.pane
	end)
	return chats
end

return { chat = chat, sort = sort }
