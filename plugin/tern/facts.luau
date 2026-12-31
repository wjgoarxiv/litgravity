-- A pane file's text as the facts card.luau draws. Each field is checked: a wrong type would break the drawing, where no one
-- could say why. A fact the file does not have is not drawn.
local tern = require("tern")
local mark = require("./mark")

local QUIET_S = 10 * 60 -- a helper without a word this long is shown as waiting
local STILL_S = 30 * 60 -- agy tells no hook that a turn was broken off; after this long without news the card holds still
local LOST_S = 2 * 60 * 60 -- a helper without a word this long is no longer counted as at work
local MOST = 3 -- helper rows; the others become "+N more"

local LOOKS = { work = true, idle = true, turn = true, done = true, paused = true, review = true, rewind = true }

local function text(value: any): string?
	return if type(value) == "string" and value ~= "" then value else nil
end
local function number(value: any): number?
	return if type(value) == "number" and value == value and math.abs(value) < 1e15 then value else nil
end
local function each(value: any, read: (any) -> any): { any }
	local out = {}
	if type(value) == "table" then
		for _, one in ipairs(value) do
			local good = read(one)
			if good ~= nil then
				table.insert(out, good)
			end
		end
	end
	return out
end
local function counted(from: any, into: { [string]: any })
	local done, total = number(from.done), number(from.total)
	if done and total and total > 0 then
		into.done, into.total = done, total
	end
	return into
end
local function named(one: any): any
	if type(one) ~= "table" or not text(one.name) then
		return nil
	end
	return counted(one, { name = one.name, state = text(one.state) or "todo", at = number(one.at) })
end

local function helper(one: any): any
	local out = named(one)
	if not out or not text(one.id) or (one.state ~= "running" and one.state ~= "back") then
		return nil -- one that is gone stays in the file for its name only
	end
	out.id, out.task, out.tool, out.seen = one.id, text(one.task), text(one.tool), number(one.seen) or out.at
	return out
end
-- From when to when, in seconds.
local function range(value: any): { number }?
	local from, to = if type(value) == "table" then number(value[1]) else nil, if type(value) == "table" then number(value[2]) else nil
	return if from and to and from <= to then { from, to } else nil
end

--- The facts of one file, or nil when it is broken.
local function read(raw: string): { [string]: any }?
	local file = tern.json.decode(raw)
	if type(file) ~= "table" or file.version ~= 1 or not number(file.at) or not text(file.state) or not text(file.title) then
		return nil
	end
	local out = counted(file, {
		at = file.at,
		look = if LOOKS[file.look] then file.look else "work",
		state = file.state,
		title = file.title,
		next = text(file.next),
		waiting = text(file.waiting),
		note = text(file.note),
		club = file.club == true,
		last = text(file.last),
		motion = text(file.motion),
	})
	local blocked = number(file.blocked)
	out.blocked = if out.total and blocked and blocked > 0 then blocked else nil -- open rows of the plan that wait for something
	if type(file.lit) == "table" and number(file.lit.at) then
		out.lit = { name = text(file.lit.name), at = file.lit.at }
	end
	local stages, skills = each(file.stages, named), each(file.skills, text)
	out.lanes = each(file.lanes, text)
	out.stages = if #stages > 0 then stages else nil
	if #skills > 0 then
		out.skills = {}
		for k, id in skills do
			out.skills[k] = { id = id, now = k == 1 and out.look ~= "done" and out.look ~= "paused" }
		end
	end
	-- What waits for the user takes the row to itself.
	if not out.waiting and type(file.tool) == "table" and text(file.tool.name) and number(file.tool.at) then
		out.tool = { name = file.tool.name, at = file.tool.at, running = file.tool.running == true }
	end
	out.live = type(file.tool) == "table"
	out.usual, out.left, out.runs = range(file.usual), range(file.left), each(file.runs, text)
	out.asked = if type(file.asked) == "table" then number(file.asked.at) else nil
	if type(file.idle) == "boolean" then
		out.idle = file.idle
	end
	out.crew = {}
	for _, state in { "running", "back" } do -- who still works comes first
		for _, one in each(file.helpers, helper) do
			if one.state == state then
				table.insert(out.crew, one)
			end
		end
	end
	-- The card names those that came back only as long as another one works.
	out.helpers = each(file.threads, named)
	if out.crew[1] and out.crew[1].state == "running" then
		table.move(out.crew, 1, #out.crew, #out.helpers + 1, out.helpers)
	end
	for _, kind in { "restart", "git", "model", "others", "release" } do
		out[kind] = text(file[kind])
	end
	return out
end

local function minutes(at: number, now: number): string?
	local all = (now - at) // 60
	return if all >= 60 then string.format("%dh%dm", all // 60, all % 60) elseif all > 0 then string.format("%dm", all) else nil
end

--- Whether a helper works, as far as its last word tells.
local function works(one: any, now: number): boolean
	return one.state == "running" and now - (one.seen or now) < LOST_S
end

-- `4–8 min` or `2–3 h`.
local function span(range: { number }): string
	local from, to, unit = math.max(1, range[1] // 60), math.max(1, math.ceil(range[2] / 60)), "min"
	if to >= 90 then
		from, to, unit = math.max(1, math.round(from / 60)), math.round(to / 60), "h"
	end
	return if from >= to then string.format("%d %s", to, unit) else string.format("%d–%d %s", from, to, unit)
end

--- Whose turn it is, when it is not the user's: how long the work usually takes, what goes on after the turn, or that nothing
--- does. Nil when agy did not tell.
local function whose(from: { [string]: any }, now: number): string?
	if from.waiting then
		return nil
	elseif from.live then
		if now - from.at / 1000 > STILL_S then
			return nil
		elseif from.left then
			return "about " .. span(from.left) .. " left"
		elseif from.usual and from.asked then
			return if now - from.asked > from.usual[2] then "longer than usual" else "usually " .. span(from.usual)
		end
		return nil
	elseif from.runs[1] then
		return "still runs: " .. from.runs[1] .. (if #from.runs > 1 then string.format(" +%d", #from.runs - 1) else "")
	end
	for _, one in from.crew do
		if works(one, now) then
			return "helpers still work"
		end
	end
	if from.idle == false then
		return "something still runs" -- agy tells that much, not what
	end
	return if from.idle and from.look ~= "paused" then "nothing runs · nothing for you" else nil
end

local DAY = { Sun = 0, Mon = 1, Tue = 2, Wed = 3, Thu = 4, Fri = 5, Sat = 6 }

--- When a limit starts anew, in seconds, from what Tern says over it: `Resets at Sat 22:00`, in the time of this computer.
local function anew(says: string, now: number): number?
	local hour, minute, half = string.match(says, "(%d%d?):(%d%d)%s*([AaPp]?)")
	if not hour then return nil end
	local at = (tonumber(hour) :: number) * 60 + (tonumber(minute) :: number)
	if string.match(says, "%d%s*[AaPp]%.?[Mm]") then
		at = at % 720 + (if string.lower(half) == "p" then 720 else 0)
	end
	local here = os.date("*t", now)
	local passed, round = here.hour * 60 + here.min, 1440
	for name, day in DAY do
		if string.find(says, "%f[%a]" .. name .. "%f[%A]") then
			at, passed, round = at + day * 1440, passed + (here.wday - 1) * 1440, 7 * 1440
		end
	end
	local wait = (at - passed) % round
	return now - here.sec + (if wait == 0 then round else wait) * 60
end

-- The time that is left: `3d6h`, `2h5m` or `45m`, in steps of so many minutes.
local function rest(at: number?, now: number, step: number): string?
	if not at or at <= now then return nil end
	local all = math.ceil((at - now) // 60 / step) * step
	if all < 60 then return all .. "m" end
	return if all < 1440 then string.format("%dh%dm", all // 60, all % 60) else string.format("%dd%dh", all // 1440, all % 1440 // 60)
end

--- What stands in the pictures at this moment. They are drawn again when it changes, so its times are in minutes.
--- `input` is what the chat's own input shows: context, model and limits, each only if it is there.
--- `step` is the number of minutes by which the time until a limit starts anew goes down.
local function view(from: { [string]: any }, input: { [string]: any }, now: number, step: number?): { [string]: any }
	local out = table.clone(from)
	out.at, out.lit = nil, nil
	out.live, out.usual, out.left, out.runs, out.asked, out.idle, out.crew = nil, nil, nil, nil, nil, nil, nil
	out.whose = whose(from, now)
	out.began = if from.lit and now - from.lit.at < mark.SECONDS then from.lit.name else nil -- the workflow a prompt just started
	-- Only the name: the clock beside it is text, and a picture that ticks would be read again every second.
	local still = now - from.at / 1000 > STILL_S
	out.tool = if from.tool and not still then from.tool.name else nil
	if still then
		out.motion = "off"
	end
	out.helpers = {}
	for k = 1, math.min(#from.helpers, MOST) do
		local one = table.clone(from.helpers[k])
		if one.state == "running" and one.at then
			one.time = if still then nil else minutes(one.at, now)
			if now - (one.seen or one.at) > QUIET_S then
				one.state = "waiting"
			end
		end
		one.at, one.seen, one.tool, one.task, one.id = nil, nil, nil, nil, nil
		out.helpers[k] = one
	end
	out.more = math.max(0, #from.helpers - MOST)
	out.model = from.model or input.model
	out.percent, out.size, out.five, out.week = input.percent, input.size, input.five, input.week
	out.five_rest, out.week_rest = rest(input.five_anew, now, step or 1), rest(input.week_anew, now, step or 1)
	return out
end

--- What a chat without a prompt yet shows: agy may run its first hook only with the first prompt.
local function blank(now: number, release: string?): { [string]: any }
	return { at = now * 1000, look = "idle", state = "READY", title = "ready", note = "no skill yet · type `lit <task>` to start one", club = false, live = false, lanes = {}, helpers = {}, crew = {}, runs = {}, release = release }
end

return { read = read, blank = blank, view = view, anew = anew, whose = whose, works = works, minutes = minutes }
