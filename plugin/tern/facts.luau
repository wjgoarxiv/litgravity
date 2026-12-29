-- A pane file's text as the facts card.luau draws. Each field is checked: a wrong type would break the drawing, where no one
-- could say why. A fact the file does not have is not drawn.
local tern = require("tern")
local mark = require("./mark")

local QUIET_S = 10 * 60 -- a helper without a word this long is shown as waiting
local STILL_S = 30 * 60 -- agy tells no hook that a turn was broken off; after this long without news the card holds still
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
	out.helpers = each(file.threads, named)
	table.move(each(file.helpers, named), 1, 99, #out.helpers + 1, out.helpers)
	for _, kind in { "restart", "git", "model", "others", "release" } do
		out[kind] = text(file[kind])
	end
	return out
end

local function minutes(at: number, now: number): string?
	local all = (now - at) // 60
	return if all >= 60 then string.format("%dh%dm", all // 60, all % 60) elseif all > 0 then string.format("%dm", all) else nil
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
			if now - one.at > QUIET_S then
				one.state = "waiting"
			end
		end
		one.at = nil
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
	return { at = now * 1000, look = "idle", state = "READY", title = "ready", note = "no skill yet · type `lit <task>` to start one", club = false, lanes = {}, helpers = {}, release = release }
end

return { read = read, blank = blank, view = view, anew = anew }
