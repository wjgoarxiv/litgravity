-- Gives every agy chat of the tab in front its LIT card and its status line, and lists the chats of all tabs in the sidebar.
-- The chats' hooks keep one small file per pane (panes.luau); this looks at them once a second, and at once when the focus or
-- a split moves, and hands Tern a style sheet and a list.
-- With no file, a broken one or one older than a day a chat looks as Tern draws it.
local tern = require("tern")
local panes = require("./panes")
local facts = require("./facts")
local grid = require("./grid")
local card = require("./card")
local measure = require("./measure")
local roster = require("./roster")

local DAY_MS = 24 * 60 * 60 * 1000
local READ_MS = 150 -- the time Tern gets to read new pictures
local INPUT_S = 5 -- how often the numbers in a chat's own input are looked up
local DRAW_S = 0.02 -- a look draws one new card and more only within this time; Tern stops a plugin for a while after 0.05
local STATES_S = 15 -- how often Tern is asked for the state of every chat, in case a change was missed
-- crew.luau tries a drawing that fails once more by itself. These are for a list that Tern itself gives up as it opens.
local AGAIN_MS = 60 * 1000 -- it is opened once more after this long
local FORGET_MS = 10 * 60 * 1000 -- a failure so long ago no longer counts
-- A corner nobody sees, where Tern reads the pictures. It is ours alone: with one for two products the last sheet would win.
local CORNER = '#panel::after { content: ""; position: absolute; left: 0; bottom: 0; width: 1px; height: 1px; opacity: 0.01; pointer-events: none; background-image: %s; }'

type Chat = { raw: string?, facts: { [string]: any }?, asked: number, input: { [string]: any }, empty: boolean?, key: string?, where: string?, css: string, pictures: { string }, tool: number, badges: { [string]: boolean }?, fresh: { [string]: boolean }, round: number }
local chats: { [number]: Chat } = {}
local wanted: { [string]: boolean } = {} -- the evenings of the cards on screen
local nights: { [string]: string } = {} -- those Tern has, by theme, each with the font it is in
local face: string? = nil -- the font of the user's terminal
local sheet, clock = "", ""
local coming: string? = nil -- the sheet whose pictures Tern reads now

-- Tern names no pane on the page, but marks which edges of the window each touches. Two chats that touch the same edges
-- cannot be told apart, so neither gets a card: better none than the card of the other.
local EDGES = { "edge-l", "edge-t", "edge-r", "foot" }
local function places(tree, edges: { boolean }, out: { [number]: string })
	if tree.pane then
		local where = ".tn-pane.agent:not(.off)"
		for k, name in EDGES do
			where ..= if edges[k] then "." .. name else ":not(." .. name .. ")"
		end
		out[tree.pane] = where
		return
	end
	local l, t, r, b = table.unpack(edges)
	local beside = tree.split == "right"
	places(tree[1], { l, t, r and not beside, b and beside }, out)
	places(tree[2], { l and not beside, t and beside, r, b }, out)
end

--- The chats that can be told from all others, each with the selector of its pane.
local function chosen(session): { [number]: string }
	local focused = session:focused()
	local tab = if focused then session:tab_of(focused) else nil
	local layout = if tab then session:layout(tab) else nil
	local all, seen, out = {}, {}, {}
	if layout then
		places(if layout.zoomed then { pane = focused } else layout.root, { true, true, true, true }, all)
	end
	for pane, where in all do
		local info = session:pane(pane)
		if info and info.kind == "agent" then
			seen[where] = (seen[where] or 0) + 1
			out[pane] = where
		end
	end
	for pane, where in out do
		if seen[where] > 1 or not panes.near(session:pane(pane)) then
			out[pane] = nil
		end
	end
	return out
end

-- agy tells its hooks neither the context nor the limits; what the chat's own input shows of them is read there. A limit
-- shown twice belongs to two groups of models, and which one runs is not said, so it stays unknown.
local function asked(session, pane: number): { [string]: any }
	local out, words, says = {}, {}, {}
	local function walk(node)
		local p, first = node.p or {}, #words + 1
		if p.role == "omp.composer.context" and type(p.value) == "number" then
			out.percent = tonumber(string.match(tostring(p.label), "^(%d+)%%$")) or math.floor(p.value * 100 + 0.5)
			out.size = if type(p.total) == "string" then string.lower(p.total) else nil
		elseif node.k == "editor" then
			return -- what the user types now
		end
		if type(p.text) == "string" then
			table.insert(words, p.text)
		end
		for _, span in if type(p.spans) == "table" then p.spans else {} do
			if type(span) == "table" and type(span.t) == "string" then
				table.insert(words, span.t)
			end
		end
		for _, child in node.c or {} do
			if p.role == "omp.composer.model" and type(child.p) == "table" and type(child.p.text) == "string" then
				out.model = child.p.text
			end
			walk(child)
		end
		if type(p.title) == "string" then
			says[table.concat(words, " ", first)] = p.title
		end
	end
	walk(session:surface(pane, { root = "dock" }).main)
	local line = table.concat(words, " ")
	for name, labels in { five = { "5h" }, week = { "7d", "1w" } } do
		local found = {}
		for _, label in labels do
			for used in string.gmatch(line, "%f[%w]" .. label .. "%s+(%d+)%%") do
				table.insert(found, tonumber(used))
			end
		end
		if #found == 1 then
			out[name] = found[1]
			for shown, title in says do
				if table.find(labels, (string.match(shown, "^(%w+)%s"))) then
					out[name .. "_anew"] = facts.anew(title, os.time())
				end
			end
		end
	end
	return out
end

-- Tern greets with the program's name; until the first prompt a chat has nothing else but what Tern sets up itself.
local function wordless(session, pane: number): boolean
	local ok, answer = pcall(function()
		local all = session:surface(pane, { root = "main", nodes = 40 }).main.c
		for _, one in all do
			if one.p.role ~= "omp.welcome" and one.p.role ~= "omp.custom" then return false end
		end
		local function name(node): string?
			if node.p.role == "omp.welcome.wordmark" then return node.p.spans[1].t end
			for _, child in node.c or {} do
				local found = name(child)
				if found then return found end
			end
			return nil
		end
		return name(all[1]) == "Antigravity"
	end)
	return ok and answer
end

-- The cards for phones are drawn by the host half, which sees no chat. A phone may show any chat, also one that is not
-- in the tab in front here. It hears all of it each time, because it may have started anew and know nothing.
local function tell(cx)
	for _, info in cx.session:panes() do
		local pane = info.pane
		local empty = info.kind == "agent" and wordless(cx.session, pane)
		if info.kind == "agent" and (empty or tern.fs.exists(panes.file(pane))) then
			local ok, input = pcall(asked, cx.session, pane)
			if ok then
				input.empty = empty
				pcall(function()
					cx.hosts:send("local", { pane = pane, input = input })
				end)
			end
		end
	end
end

local function read(pane: number): string?
	local ok, raw = pcall(function()
		return tern.fs.read(panes.file(pane), 65536)
	end)
	return if ok then raw else nil
end

--- What is known of a pane's chat now, or nil when its file tells nothing.
local function known(session, pane: number, now: number): Chat?
	local chat = chats[pane]
	if not chat then
		chat = { asked = 0, input = {}, css = "", pictures = {}, tool = 0, fresh = {}, round = 0 }
		chats[pane] = chat
	end
	local raw = read(pane)
	if raw ~= chat.raw then
		chat.raw = raw
		local good, found = pcall(facts.read, raw or "")
		chat.facts = if good then found else nil
	end
	chat.empty = (raw == nil or chat.facts ~= nil and not chat.facts.last) and wordless(session, pane)
	if raw == nil then
		chat.facts = if chat.empty then facts.blank(now, panes.release) else nil
	end
	if not chat.facts or math.abs(now * 1000 - chat.facts.at) > DAY_MS then
		return nil
	end
	if now - chat.asked >= INPUT_S then
		local good, input = pcall(asked, session, pane)
		chat.input = if good then input else {}
		chat.asked = if good then now else 0 -- a chat that has no input yet is asked again at the next look
	end
	return chat
end

-- The badges a chat works at. One that was not there before opens with a flash, and every change begins a new round of motion
-- under a new name, because one that runs already would go on over the opening.
local function work(chat: Chat, model: { [string]: any })
	local badges, fresh, changed = {}, {}, false
	local function badge(text: string)
		local name = string.gsub(text, " %d+/%d+$", "") -- a count that goes on makes no new badge
		badges[name] = true
		if chat.badges and not chat.badges[name] then
			fresh[text], changed = true, true
		end
	end
	for _, stage in model.stages or {} do
		if stage.state == "now" then badge(stage.name) end
	end
	for _, skill in model.skills or {} do
		if skill.now then badge(skill.id) end
	end
	chat.badges = badges
	if changed then
		chat.fresh, chat.round = fresh, chat.round + 1
	end
end

-- What Tern keeps for this plugin over a reload. When it cannot, the marks and the folding are lost, never the card or the list.
local function store(verb: string, ...): any
	local good, found = pcall(tern.kv[verb], ...)
	return if good then found else nil
end

-- The list in the sidebar. `off`: the user put it away, or it broke twice; then it stays away in this window.
local crew = { mounted = false, off = false, broke = false, folded = store("get", "crew-folded") == true, shown = "", asked = 0 }
local files: { [number]: { raw: string, facts: { [string]: any }? } } = {}
local told: { [number]: { state: string, answer: string? } } = {} -- what Tern says of each chat
local fill: { [number]: { at: number, percent: number? } } = {} -- how full the context of each chat was, and when that was read

-- How a turn ended while its tab was not in front, or since when a chat asks. It outlives a reload, and every window keeps
-- its own here, so each change begins with what stands there now.
local function marks(): { [string]: { how: string, at: number } }
	local kept = store("get", "crew-marks")
	return if type(kept) == "table" then kept else {}
end
local function mark(pane: number, how: string?, at: number?)
	local kept, now = marks(), os.time()
	kept[tostring(pane)] = if how then { how = how, at = at or now } else nil
	for key, one in kept do
		if (now - one.at) * 1000 > DAY_MS then
			kept[key] = nil
		end
	end
	store("set", "crew-marks", kept)
end

local function in_front(session, pane: number): boolean
	local focused = session:focused()
	return focused ~= nil and session:tab_of(focused) == session:tab_of(pane)
end

--- What the file of an agy chat tells, whichever tab it is in; nil for any other pane.
local function stands(info, now: number): { [string]: any }?
	if not panes.near(info) then
		return nil
	end
	local raw = read(info.pane)
	if raw == nil then
		files[info.pane] = nil
		return if string.match(info.program or "", "([^/\\]+)$") == "agy" then facts.blank(now, nil) else nil
	end
	local file = files[info.pane]
	if not file or file.raw ~= raw then
		local good, found = pcall(facts.read, raw)
		file = { raw = raw, facts = if good then found else nil }
		files[info.pane] = file
	end
	return if file.facts and math.abs(now * 1000 - file.facts.at) <= DAY_MS then file.facts else nil
end

--- Every agy chat of the window, sorted, and whether nothing runs in it.
local function gather(cx): ({ any }, boolean)
	local session, now = cx.session, os.time()
	if now - crew.asked >= STATES_S then
		crew.asked = now
		for _, agent in cx.agents:list() do
			told[agent.pane] = { state = agent.state, answer = agent.last_message }
		end
	end
	local all, quiet, focused, kept, stale = {}, true, session:focused(), marks(), nil
	for _, info in session:panes() do
		if info.kind == "agent" then
			local pane = info.pane
			local has = kept[tostring(pane)]
			if has and has.how ~= "ask" and in_front(session, pane) then
				mark(pane)
				has = nil
			end
			local from = stands(info, now)
			if from then
				local says, used = told[pane], fill[pane]
				local one = roster.chat(info, from, {
					state = if says then says.state else nil,
					answer = if says then says.answer else nil,
					percent = if used then used.percent else nil,
					mark = has,
				}, now)
				if (one.mood == "ask") ~= (has ~= nil and has.how == "ask") then
					mark(pane, if one.mood == "ask" then "ask" else nil, one.at)
				end
				one.here = pane == focused
				quiet = quiet and one.quiet
				table.insert(all, one)
				if not used or now - used.at >= STATES_S and (not stale or fill[stale] and used.at < fill[stale].at) then
					stale = pane
				end
			else
				quiet = false -- a chat of another program tells nothing here
			end
		elseif info.kind == "terminal" and info.busy then
			quiet = false
		end
	end
	if stale then -- one chat a look, so many chats take no longer
		local good, input = pcall(asked, session, stale)
		fill[stale] = { at = now, percent = if good then input.percent else nil }
	end
	return roster.sort(all), quiet
end

local function list(cx)
	local all, quiet = gather(cx)
	local asks, working = 0, 0
	for _, one in all do
		asks += if one.mood == "ask" then 1 else 0
		working += one.working + (if one.mood == "work" then 1 else 0)
	end
	if #all == 0 or crew.off then
		if crew.mounted then
			crew.mounted, crew.shown = false, ""
			tern.ui.unmount("crew")
		end
		return
	end
	local model = {
		chats = all,
		folded = crew.folded,
		asks = asks > 0,
		sum = if asks > 0 then asks .. " for you" elseif working > 0 then working .. " at work" elseif quiet then "nothing runs" else "",
		tip = if asks + working == 0 and quiet then "No chat, helper or command runs in this window. It is safe to close." else nil,
	}
	local text = tern.json.encode(model)
	if text == crew.shown then
		return
	end
	crew.shown = text
	if crew.mounted then
		tern.ui.update("crew", model)
		return
	end
	crew.mounted = true
	tern.ui.mount("crew", {
		ui = "crew",
		slot = "sidebar.panel",
		model = model,
		event = function(ev, later)
			local pane = if ev.ev == "go" then tonumber(ev.value) else nil
			if pane and later.session:pane(pane) then
				later.layout:focus(pane)
			elseif ev.ev == "fold" then
				crew.folded = not crew.folded
				store("set", "crew-folded", crew.folded)
				pcall(list, later)
			end
		end,
		closed = function(why)
			crew.mounted, crew.shown = false, ""
			crew.off = why ~= "detached"
			if why == "failed" and not crew.broke then
				crew.broke = true
				tern.timer(AGAIN_MS, function()
					crew.off = false
				end)
				tern.timer(FORGET_MS, function()
					crew.broke = false
				end)
			end
		end,
	})
end

tern.on("agent_state", function(ev, cx)
	told[ev.pane] = { state = ev.new, answer = if told[ev.pane] then told[ev.pane].answer else nil }
	crew.asked = 0 -- its answer is a new one
	local has = marks()[tostring(ev.pane)]
	if ev.new == "working" then
		if has then
			mark(ev.pane)
		end
	elseif ev.old == "working" and ev.new == "idle" and not has and not in_front(cx.session, ev.pane) then
		mark(ev.pane, "done") -- a program that only shows its progress ends a turn without `agent_finished`, unless it failed
	end
end)
tern.on("agent_finished", function(ev, cx)
	if (ev.result == "done" or ev.result == "failed") and not in_front(cx.session, ev.pane) then
		mark(ev.pane, ev.result)
	end
end)
tern.on("pane_closed", function(ev)
	files[ev.pane], told[ev.pane], fill[ev.pane] = nil, nil, nil
	if marks()[tostring(ev.pane)] then
		mark(ev.pane)
	end
end)
tern.command({
	id = "next",
	title = "Next agy chat that needs me",
	icon = "sparkle",
	run = function(cx)
		local pane = roster.next_in_need((gather(cx)))
		if pane then
			cx.layout:focus(pane)
		else
			cx:toast("info", "No agy chat needs you")
		end
	end,
})

local function look(cx)
	local session, now, box, font = cx.session, os.time(), measure.set(cx.settings)
	local all = chosen(session)
	for pane in chats do
		if not all[pane] then
			chats[pane] = nil
		end
	end
	local order, rules, ticks, pictures, skies = {}, {}, {}, {}, {}
	for pane in all do
		table.insert(order, pane)
	end
	table.sort(order)
	local began, late = os.clock(), false
	for _, pane in order do
		local chat = known(session, pane, now)
		if chat then
			local model = facts.view(chat.facts :: any, chat.input, now)
			model.empty, model.box, model.font = chat.empty, box, font
			work(chat, model)
			local key = all[pane] .. chat.round .. tern.json.encode(model)
			if key ~= chat.key and not late then
				chat.css, chat.pictures, chat.tool = card.sheet(all[pane], model, string.format("litgravity-%d-%d", pane, chat.round), chat.fresh)
				chat.key, chat.where = key, all[pane]
				late = os.clock() - began > DRAW_S
			end
			if chat.where == all[pane] then -- or its card comes with the next look
				skies[card.sky(model)] = true
				table.insert(rules, chat.css)
				table.insert(ticks, if model.tool then card.clock(all[pane], model, (chat.facts :: any).tool, now, chat.tool) else "")
				table.move(chat.pictures, 1, #chat.pictures, #pictures + 1, pictures)
			end
		end
	end
	wanted = skies
	if font ~= face then
		face = font -- Tern tells it to the chats only, not to the sidebar
		tern.css("litgravity-font", if font then string.format('html { --litgravity-font: "%s", var(--mono); }', table.concat(grid.faces(font), '", "')) else "")
	end
	local css = table.concat(rules, "\n")
	-- Tern reads a picture on the side, so the card would blink with a new one. The sheet waits until its pictures are read.
	if css == sheet then
		coming = nil
	elseif css ~= coming then
		coming = css
		tern.css("litgravity-corner", if #pictures > 0 then string.format(CORNER, table.concat(pictures, ", ")) else "")
		tern.timer(READ_MS, function()
			if coming == css then
				sheet, coming = css, nil
				tern.css("litgravity-chats", css)
			end
		end)
	end
	local live = table.concat(ticks, "\n")
	if live ~= clock then
		clock = live
		tern.css("litgravity-clock", live)
	end
end

-- An evening takes a while to draw, and Tern gives a plugin little time at once: one a second, until all are there.
local function dusk()
	for name in wanted do
		for _, theme in { "dark", "light" } do
			local key = theme .. "-" .. name
			if nights[key] ~= (face or "") then
				nights[key] = face or ""
				tern.css("litgravity-" .. key, card.night(name, theme, face))
				return
			end
		end
	end
end

local function tick(cx)
	tern.timer(1000, tick)
	pcall(look, cx)
	tern.timer(20, dusk)
	tern.timer(40, function(later)
		pcall(list, later)
	end)
end
tern.css("litgravity-film", card.keyframes)
tern.timer(0, tick)
if panes.phone then
	local function again(cx)
		tern.timer(INPUT_S * 1000, again)
		pcall(tell, cx)
	end
	tern.timer(1000, again)
end
for _, name in { "focus", "split_resized" } do
	tern.on(name, function(_, cx)
		pcall(look, cx)
	end)
end
