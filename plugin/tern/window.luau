-- Once a second, and at once when the focus moves: the focused pane's file, drawn as the LIT card under the chat. With no
-- file, a broken one or one older than a day nothing is mounted and no style of ours is left, so the window has no gap and
-- another product's card has the bar to itself.
local tern = require("tern")
local panes = require("./panes")

local DAY_MS = 24 * 60 * 60 * 1000
local QUIET_S = 10 * 60 -- a helper without a word this long is shown as waiting
local ROW = 20 -- px; the same number stands in card.css
local MOST = 3 -- helper rows; the others become "+N more"

local LOOKS = { work = true, idle = true, turn = true, done = true, paused = true, review = true, rewind = true }

-- The bar has 26 px of its own; `--tn-wg-lift` is Tern's own variable for more. Were it renamed, the bar would stay one row
-- high, and so would the card. A low window keeps one row, and so does the dock layout, whose bar is the title bar.
local ROOM = [[
html.tn-widgets:not(.lay-dock) { --litgravity-room: %dpx; --tn-wg-lift: calc(var(--litgravity-room) * var(--tn-zoom, 1)); }
@media (max-height: 519px) { html.tn-widgets:not(.lay-dock) { --litgravity-room: 0px; } }
html.tn-widgets #widgetbar:has(.plugin-mount[data-plugin='litgravity']):not(.editing) {
	align-items: stretch; padding-bottom: 0;
	.wg-row { height: 100%%; }
}
]]

local seen: string? = nil -- the file text last read
local model: { [string]: any }? = nil -- its facts, checked
local mounted = false
local second = 0 -- the clock second on screen
local rows = 0 -- the height the room sheet gives
local folded = tern.kv.get("folded") == true

-- The file's fields, each checked: a wrong type would break the drawing, where no one could say why.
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

local function facts(raw: string): { [string]: any }?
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
		since = number(file.since),
		club = file.club == true,
	})
	local stages, skills, lanes = each(file.stages, named), each(file.skills, text), each(file.lanes, text)
	out.stages = if #stages > 0 then stages else nil
	out.lanes = if #lanes > 0 then lanes else nil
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
	out.foot = {}
	local lead = { release = "v", restart = "restart to " }
	for _, kind in { "restart", "git", "model", "others", "release" } do
		local value = text(file[kind])
		if value then
			table.insert(out.foot, { kind = kind, text = (lead[kind] or "") .. value })
		end
	end
	return out
end

local function clock(at: number): string
	local all = math.max(0, os.time() - at)
	local h, m, s = all // 3600, all // 60 % 60, all % 60
	return if h > 0 then string.format("%d:%02d:%02d", h, m, s) else string.format("%d:%02d", m, s)
end

-- What card.luau draws of the facts at this second.
local function view(from: { [string]: any }): { [string]: any }
	local next = table.clone(from)
	if from.tool then
		next.tool = { name = from.tool.name, time = clock(from.tool.at), running = from.tool.running }
	end
	-- The route's own clock runs with the turn; at rest nothing ticks.
	next.age = if from.tool and from.since then clock(from.since) else nil
	next.helpers = {}
	for k = 1, math.min(#from.helpers, MOST) do
		local one = table.clone(from.helpers[k])
		if one.state == "running" and one.at and os.time() - one.at > QUIET_S then
			one.state = "waiting"
		end
		next.helpers[k] = one
	end
	next.more = math.max(0, #from.helpers - MOST)
	next.folded = folded
	return next
end

local function room(from: { [string]: any })
	local need = if folded then 1 else 5 + math.min(#from.helpers, MOST)
	if need ~= rows then
		rows = need
		tern.css("room", string.format(ROOM, (rows - 1) * ROW))
	end
end

-- Without a card the bar needs no room, and its other widgets keep their place.
local function hide()
	model = nil
	if mounted then
		mounted = false
		rows = 0
		tern.ui.unmount("card")
		tern.css("room", "")
		tern.chrome.refresh() -- Tern opens and closes the bar only when its chrome is drawn again
	end
end

local function show(from: { [string]: any })
	model = from
	room(from)
	second = os.time()
	if mounted then
		tern.ui.update("card", view(from))
		return
	end
	mounted = true
	tern.ui.mount("card", {
		ui = "card",
		slot = "statusbar.widget",
		model = view(from),
		event = function(ev)
			if ev.ev == "fold" and model then
				folded = not folded
				tern.kv.set("folded", folded)
				show(model)
			end
		end,
		closed = hide,
	})
	tern.chrome.refresh()
end

local function look(pane: number?)
	local ok, raw = pcall(function()
		return tern.fs.read(panes.file(pane), 65536)
	end)
	raw = if ok then raw else nil
	local changed = raw ~= seen
	if changed then
		seen = raw
		local good, now = pcall(facts, raw or "")
		model = if good then now else nil
	end
	if not model or math.abs(os.time() * 1000 - model.at) > DAY_MS then
		hide()
	elseif changed or (model.tool and os.time() ~= second) then
		show(model)
	end
end

local function tick(cx)
	tern.timer(1000, tick)
	pcall(look, cx.session:focused())
end
tern.timer(0, tick)
tern.on("focus", function(ev)
	pcall(look, ev.pane)
end)
