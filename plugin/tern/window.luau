-- Gives every agy chat of the tab in front its LIT card and its status line. The chat's hooks keep one small file per pane
-- (panes.luau); this looks at them once a second, and at once when the focus or a split moves, and hands Tern a style sheet.
-- With no file, a broken one or one older than a day a chat looks as Tern draws it.
local tern = require("tern")
local panes = require("./panes")
local facts = require("./facts")
local card = require("./card")

local DAY_MS = 24 * 60 * 60 * 1000
local READ_MS = 150 -- the time Tern gets to read new pictures
local INPUT_S = 5 -- how often the numbers in a chat's own input are looked up
local AGAIN_S = 60 -- how often phone.luau hears them again
-- A corner nobody sees, where Tern reads the pictures. It is ours alone: with one for two products the last sheet would win.
local CORNER = '#panel::after { content: ""; position: absolute; left: 0; bottom: 0; width: 1px; height: 1px; opacity: 0.01; pointer-events: none; background-image: %s; }'

type Chat = { raw: string?, facts: { [string]: any }?, asked: number, input: { [string]: any }, empty: boolean?, key: string?, css: string, pictures: { string }, badges: { [string]: boolean }?, fresh: { [string]: boolean }, round: number }
local chats: { [number]: Chat } = {}
local wanted: { [string]: boolean } = {} -- the evenings of the cards on screen
local nights: { [string]: boolean } = {} -- those Tern has, by theme
local sheet, clock = "", ""
local coming: string? = nil -- the sheet whose pictures Tern reads now
local told: { [number]: { at: number, text: string } } = {} -- what phone.luau knows of each chat's input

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
		if seen[where] > 1 then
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
-- in the tab in front here.
local function tell(cx, now: number)
	for _, info in cx.session:panes() do
		local pane = info.pane
		local empty = info.kind == "agent" and wordless(cx.session, pane)
		if info.kind == "agent" and (empty or tern.fs.exists(panes.file(pane))) then
			local ok, input = pcall(asked, cx.session, pane)
			if ok then input.empty = empty end
			local text = if ok then tern.json.encode(input) else ""
			local known = told[pane]
			if ok and next(input) and not (known and known.text == text and now - known.at < AGAIN_S) then
				told[pane] = { at = now, text = text }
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
		chat = { asked = 0, input = {}, css = "", pictures = {}, fresh = {}, round = 0 }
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

local function look(session)
	local now = os.time()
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
	for _, pane in order do
		local chat = known(session, pane, now)
		if chat then
			local model = facts.view(chat.facts :: any, chat.input, now)
			model.empty = chat.empty
			work(chat, model)
			local key = all[pane] .. chat.round .. tern.json.encode(model)
			if key ~= chat.key then
				chat.css, chat.pictures = card.sheet(all[pane], model, string.format("litgravity-%d-%d", pane, chat.round), chat.fresh)
				chat.key = key
			end
			skies[card.sky(model)] = true
			table.insert(rules, chat.css)
			table.insert(ticks, if model.tool then card.clock(all[pane], model, (chat.facts :: any).tool, now) else "")
			table.move(chat.pictures, 1, #chat.pictures, #pictures + 1, pictures)
		end
	end
	wanted = skies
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
			if not nights[key] then
				nights[key] = true
				tern.css("litgravity-" .. key, card.night(name, theme))
				return
			end
		end
	end
end

local function tick(cx)
	tern.timer(1000, tick)
	pcall(look, cx.session)
	tern.timer(20, dusk)
end
tern.css("litgravity-film", card.keyframes)
tern.timer(0, tick)
if panes.phone then
	local function again(cx)
		tern.timer(INPUT_S * 1000, again)
		pcall(tell, cx, os.time())
	end
	tern.timer(1000, again)
end
for _, name in { "focus", "split_resized" } do
	tern.on(name, function(_, cx)
		pcall(look, cx.session)
	end)
end
