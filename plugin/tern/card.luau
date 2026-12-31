-- Draws the LIT card above a chat's input and the status line below it, as a style sheet for that chat's pane. Tern gives a
-- plugin no place inside a chat, but generated content stands in its flow: it moves with the input, covers nothing and is
-- gone with the sheet. It has one colour for all its letters, so the letters are in pictures; only the clock is text.

local evening = require("./evening")
local glow = require("./glow")
local mark = require("./mark")
local measure = require("./measure")

local CELL = 7.2 -- px, a cell of the 12 px mono face
local ROW = 20
local HALF = 380 -- px, the picture at the right end: the state and the frame
local NARROW = 600 -- px; a narrower chat has no evening
local PHONE = 43 -- cells; the words that fit in a row on a phone

local INK = {
	dark = {
		ink = "#e8ecf4", dim = "#7d8590", rail = "#46505c", track = "#2a2340", chip = "#2b2f38", chipink = "#c3cad4", night = "#0b0f14",
		flame = "#ff6337", rose = "#ff4c66", pink = "#ff2d95", plum = "#d85cd0", violet = "#b48cff", cyan = "#5fd7ff", green = "#6bdb8f", amber = "#ffaf3c", red = "#ff5f5f", gold = "#ffd24a",
	},
	light = {
		ink = "#1f2430", dim = "#5f6672", rail = "#c3cad4", track = "#ddd6ee", chip = "#e4e6ea", chipink = "#40474f", night = "#0b0f14",
		flame = "#bd3f0b", rose = "#c02a42", pink = "#c0186b", plum = "#93309e", violet = "#6a3fd1", cyan = "#006f99", green = "#17783f", amber = "#9a5b00", red = "#c42f2f", gold = "#8a6400",
	},
}
local FIRE = { "flame", "rose", "pink", "plum", "violet", "cyan" } -- the stages, and the rules of the status line

-- By look: the leading ink, the chip of the stage at work, the LIT pill, for each theme the edge from left to right, the
-- evening, and whether the card moves.
local NEON = { dark = { "#ff2d95", "#b48cff", "#5fd7ff" }, light = { "#e0247f", "#8a5cf0", "#1c9ccb" } }
local GOLD = { dark = { "#ffaf3c", "#ffd080", "#ffaf3c" }, light = { "#d08a1c", "#e8b04e", "#d08a1c" } }
-- The evenings by name, each for both themes or for each: the sun from top to bottom, the sea from under the sun outward.
local function both(colours) return { dark = colours, light = colours } end
local EVENINGS = {
	cool = both({ sun = { "#7dcfff", "#7aa2f7", "#c890dc" }, sea = { "#f7768e", "#bb9af7", "#7aa2f7", "#7dcfff", "#3d59a1" } }),
	warm = both({ sun = { "#ffc95a", "#ffaf3c", "#e08a1e" }, sea = { "#ffd98a", "#ffaf3c", "#e08a1e", "#9a6420", "#5a4020" } }),
	mint = both({ sun = { "#d6f5aa", "#96e696", "#6bdb8f" }, sea = { "#d6f5aa", "#6bdb8f", "#5fd7ff", "#7aa2f7", "#3d59a1" } }),
	club = both({ sun = { "#ffe882", "#ffd24a", "#daa520" }, sea = { "#ffec96", "#ffd24a", "#daa520", "#a0782a", "#604a22" } }),
	night = {
		dark = { sun = { "#466f82", "#46587f", "#6b5276" }, sea = { "#6b5276", "#5d5c86", "#46587f", "#466f82", "#30405e" } },
		light = { sun = { "#bfe0ee", "#bccaec", "#e0cbe6" }, sea = { "#e0cbe6", "#c9bfe2", "#bccaec", "#bfe0ee", "#a9b8d6" } },
	},
}
local FAINT = { dark = "#30363d", light = "#d5dae2" }
local BRAND, SKY = { "#7dcfff", "#7aa2f7", "#bb9af7", "#f7768e" }, { "#b48cff", "#5fd7ff" }
local LOOKS = {
	work = { moves = true, lead = "cyan", chip = SKY, pill = BRAND, edge = NEON, sun = "cool" },
	review = { moves = true, lead = "cyan", chip = SKY, pill = BRAND, edge = NEON, sun = "cool" },
	idle = {
		lead = "dim", chip = SKY, pill = BRAND,
		edge = { dark = { "#82305a", "#67578c", "#3f7286" }, light = { "#d9a3bf", "#b9a9dc", "#9cc4d4" } },
		sun = "night",
	},
	turn = { lead = "amber", chip = { "#ff9a3c", "#ffc95a" }, pill = { "#ffc95a", "#ffaf3c" }, edge = GOLD, sun = "warm", warm = true },
	paused = { lead = "amber", chip = { "#c9a063", "#dcbb84" }, pill = BRAND, edge = GOLD, sun = "warm", warm = true },
	done = {
		lead = "green", chip = { "#5fd7ff", "#6bdb8f" }, pill = BRAND,
		edge = { dark = { "#5fd7ff", "#6bdb8f", "#5fd7ff" }, light = { "#1c9ccb", "#2ca45c", "#1c9ccb" } },
		sun = "mint",
	},
	rewind = { moves = true, lead = "violet", chip = { "#ff6337", "#ffd23c", "#6bdb8f", "#5fd7ff" }, pill = { "#ff2d95", "#ff6337", "#ffd23c", "#6bdb8f", "#5fd7ff" }, edge = { dark = { "#ff2d95", "#ffd23c", "#9b6bff" }, light = { "#ff2d95", "#d9a400", "#9b6bff" } }, sun = "cool" },
}
local HELPER = { running = { "●", "green" }, waiting = { "○", "dim" }, back = { "✓", "green" }, failed = { "✗", "red" }, blocked = { "!", "amber" }, paused = { "‖", "dim" } }
local LANE = { "cyan", "violet", "plum", "green", "gold" }
local SPIN = { "⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏" }

-- How many cells a letter takes, as measured in Tern: Hangul and Han come from a narrower face than two cells, an emoji from
-- a wider one than one.
local function wide(code: number): number
	if code >= 0x1F000 and code < 0x20000 then
		return 1.667
	end
	local two = code >= 0x1100 and (code <= 0x11FF or code >= 0x2E80 and code <= 0xD7A3 or code >= 0xF900 and code <= 0xFAFF or code >= 0xFF00 and code <= 0xFF60 or code >= 0x20000)
	return if two then 1.445 else 1
end
local function cells(text: string): number
	local all = 0
	for _, code in utf8.codes(text) do
		all += wide(code)
	end
	return all
end
local function cut(text: string, most: number): string
	if cells(text) <= most then
		return text
	end
	local all, at = 1, 1
	for from, code in utf8.codes(text) do
		all += wide(code)
		if all > most then
			at = from
			break
		end
	end
	return string.sub(text, 1, at - 1) .. "…"
end

-- One row of letters: its pieces, each with the cell it starts at.
local Row = {}
Row.__index = Row
local function row(from: number?)
	return setmetatable({ pieces = {}, at = from or 0 }, Row)
end
function Row.gap(self: any, n: number?)
	self.at += n or 1
	return self
end
function Row.to(self: any, at: number)
	self.at = math.max(self.at, at)
	return self
end
--- `live` names a badge that moves while agy works, or a rail a light walks along.
function Row.put(self: any, text: string, ink: string, fill: string?, live: string?)
	local all = cells(text)
	table.insert(self.pieces, { text = text, ink = ink, at = self.at, wide = all, fill = fill, live = live })
	self.at += all
	return self
end
function Row.chip(self: any, text: string, ink: string, fill: string, live: string?)
	return self:gap():put(text, ink, fill, live):gap()
end
function Row.gauge(self: any, percent: number?, long: number, fill: string)
	table.insert(self.pieces, { at = self.at, wide = long, fill = fill, percent = math.clamp(percent or 0, 0, 100) })
	self.at += long
	return self
end
--- Words with `commands` between backticks: those are bright.
function Row.words(self: any, text: string, ink: string, bright: string)
	for plain, command in string.gmatch(text .. "``", "([^`]*)`([^`]*)`") do
		if plain ~= "" then self:put(plain, ink) end
		if command ~= "" then self:put(command, bright) end
	end
	return self
end

local ESCAPES = { ["&"] = "&amp;", ["<"] = "&lt;", [">"] = "&gt;", ['"'] = "&quot;" }
local function safe(text: string): string
	return (string.gsub(string.gsub(text, "%c", " "), '[&<>"]', ESCAPES))
end

local URL = { ["%"] = "%25", ["#"] = "%23", ['"'] = "'" } -- the quotes in the letters are escaped before
local function picture(width: number, height: number, shapes: { string }): string
	local svg = string.format('<svg xmlns="http://www.w3.org/2000/svg" width="%.1f" height="%d" font-family="Ioskeley Mono Term, SF Mono, Menlo, Consolas, monospace" font-size="12" font-weight="500" xml:space="preserve">%s</svg>', width, height, table.concat(shapes))
	return 'url("data:image/svg+xml,' .. string.gsub(svg, '[%%#"]', URL) .. '")'
end

local function gradient(id: string, colours: { string }): string
	local stops = {}
	for k, colour in colours do
		stops[k] = string.format('<stop offset="%.2f" stop-color="%s"/>', (k - 1) / (#colours - 1), colour)
	end
	return string.format('<linearGradient id="%s">%s</linearGradient>', id, table.concat(stops))
end

--- The shapes and letters of some rows in one theme. A badge that moves is a film of its own, under these letters.
local function draw(rows: { any }, theme: string, look: any, moves: boolean?): { string }
	local palette = INK[theme]
	local out = {}
	local fills: { [string]: { string }? } = { lit = look.pill, now = look.chip, ctx = { "#8f6bff", "#b48cff" }, task = if look.warm then { "#ff6337", "#ffaf3c" } else { "#ff2d95", "#b48cff", "#5fd7ff" } }
	for k, one in rows do
		local y = (k - 1) * ROW
		for n, piece in one.pieces do
			local x, width = piece.at * CELL, piece.wide * CELL
			local fill = palette[piece.fill] or piece.fill
			local id = fill and string.match(fill, "^url%(#(%a+)%)$")
			local colours = id and fills[id]
			if colours then
				table.insert(out, gradient(id, colours)) -- once, and only where something is filled with it
				fills[id] = nil
			end
			if piece.percent then
				table.insert(out, string.format('<clipPath id="g%d-%d"><rect x="%.1f" y="%d" width="%.1f" height="11" rx="5.5"/></clipPath><g clip-path="url(#g%d-%d)"><rect x="%.1f" y="%d" width="%.1f" height="11" fill="%s"/><rect x="%.1f" y="%d" width="%.1f" height="11" fill="%s"/></g>',
					k, n, x, y + 5, width, k, n, x, y + 5, width, palette.track, x, y + 5, width * piece.percent / 100, fill))
				continue
			end
			if fill and not (moves and piece.live) then
				table.insert(out, string.format('<rect x="%.1f" y="%d" width="%.1f" height="18" rx="9" fill="%s"/>', x - CELL * 0.9, y + 1, width + CELL * 1.8, fill))
			end
			table.insert(out, string.format('<text x="%.1f" y="%d" fill="%s"%s>%s</text>', x, y + 14, palette[piece.ink], if piece.ink == "night" then ' font-weight="700"' else "", safe(piece.text)))
		end
	end
	return out
end

local function heat(percent: number, calm: string): string
	return if percent >= 90 then "red" elseif percent >= 70 then "amber" else calm
end

-- The stages in their order. `room` is how many cells a phone's row holds: what does not fit goes on in the next row.
local function path(stages, room: number?): { any }
	local line = row(2)
	local rows = { line }
	if not stages then
		line:put("○ PLAN", "dim"):gap():put("──", "rail"):gap():put("○ WORK", "dim"):gap():put("──", "rail"):gap():put("○ REVIEW", "dim")
		return rows
	end
	for k, stage in stages do
		local own = FIRE[(k - 1) % #FIRE + 1]
		if k > 1 then
			local done = stages[k - 1].state == "done"
			if room and line.at + 4 + cells(stage.name) + (if stage.state == "now" or stage.state == "done" then 2 else 0) > room then
				line = row(2)
				table.insert(rows, line)
			else
				line:gap()
			end
			line:put(if done then "━━" else "──", if done then FIRE[(k - 2) % #FIRE + 1] else "rail", nil, if stage.state == "now" then "rail" else nil):gap()
		end
		if stage.state == "now" then
			line:chip(stage.name, "night", "url(#now)", "stage")
		elseif stage.state == "done" then
			line:put(stage.name .. " ✓", own)
		else
			line:put(stage.name, "dim")
		end
	end
	return rows
end

local function skills(line, m)
	if m.skills then
		line:put("skills", "dim"):gap()
		for k, skill in m.skills do
			if k > 1 then line:gap() end
			line:chip(skill.id, if skill.now then "night" else "chipink", if not skill.now then "chip" elseif m.look == "turn" then "#ffc95a" else "#5fd7ff", if skill.now then "skill" else nil)
		end
	elseif m.note then
		line:words(m.note, "dim", "cyan")
	end
	return line
end

local function step(line, m, lead: string)
	if m.total or m.waiting or m.next or (m.note and m.skills) then line:put("└ ", "dim") end
	if m.total then
		line:put("task ", "dim"):put(string.format("%d/%d", m.done, m.total), "ink"):gap()
		line:gauge(100 * m.done / m.total, 6, if m.look == "done" then "green" else "url(#task)"):gap()
	end
	if m.waiting then
		line:words(m.waiting, "ink", lead)
	elseif m.next then
		line:put(if m.phone then "▸ " else "next ▸ ", "dim"):put(if m.phone then cut(m.next, PHONE + 3 - line.at) else m.next, "ink")
	elseif m.note and m.skills then
		line:words(m.note, "dim", lead)
	end
	return line
end

local function helpers(rows: { any }, m)
	-- The states stand under each other, behind the rails, or behind the counts when any helper has one.
	local states = 33
	for _, one in m.helpers do
		if one.total then states = 39 end
	end
	for k, one in m.helpers do
		local sign = HELPER[one.state] or HELPER.running
		local line = row(2):put(if k == #m.helpers then "└─ " else "├─ ", "dim"):put(sign[1] .. " ", sign[2]):put(cut(one.name, 20), "ink"):to(28)
		if one.total then
			line:gauge(100 * one.done / one.total, 4, "green"):gap():put(string.format("%d/%d", one.done, one.total), "ink"):gap()
		elseif not m.phone then
			line:put("━━━━", if one.state == "back" then "green" else "rail", nil, if one.state == "running" then "rail" else nil):gap()
		end
		line:to(if m.phone and states == 33 then 28 else states):put(one.state, sign[2])
		if one.time then line:put(" · " .. one.time, "dim") end
		if k == #m.helpers and m.more > 0 then line:gap(2):put(string.format("+%d more", m.more), "dim") end
		table.insert(rows, line)
	end
end

-- The rows between the two edges.
local function body(m, lead: string): { any }
	local rows = path(m.stages, if m.phone then PHONE else nil)
	if m.total or m.waiting or m.next or m.tool or (m.note and m.skills) then
		table.insert(rows, step(row(2), m, lead))
	end
	helpers(rows, m)
	local last = skills(row(2), m)
	if m.whose then
		local says = if m.phone then cut(m.whose, PHONE) else m.whose
		if m.phone and last.at > 2 and last.at + 3 + cells(says) > PHONE then
			table.insert(rows, last)
			last = row(2)
		end
		last:put((if last.at > 2 then " · " else "") .. says, "dim")
	end
	table.insert(rows, last)
	if #rows == 2 then
		table.insert(rows, row()) -- the evening is three rows high
	end
	return rows
end

-- What stands in the lower edge, in its order. In a narrow chat the last ones go, each as a whole.
local FOOT = {
	restart = function(line, m) line:put("restart to " .. m.restart, "amber") end,
	percent = function(line, m)
		line:put("ctx ", "dim"):put(string.format("%d%%", m.percent), heat(m.percent, "cyan")):gap():gauge(m.percent, 6, heat(m.percent, "url(#ctx)"))
		if m.size then line:gap():put(m.size, "dim") end
	end,
	git = function(line, m) line:put("git ", "dim"):put(cut(m.git, 28), "cyan") end,
	model = function(line, m) line:put(cut(m.model, 28), "ink") end,
	others = function(line, m) line:put(m.others, "dim") end,
	release = function(line, m) line:put("v" .. m.release, "dim") end,
}
local function feet(m): { any }
	local kinds = {}
	for _, kind in { "restart", "percent", "git", "model", "others", "release" } do
		if m[kind] then table.insert(kinds, kind) end
	end
	local out = {}
	for most = if m.phone then math.min(1, #kinds) else #kinds, math.min(1, #kinds), -1 do
		local line = row(2)
		for k = 1, most do
			if k > 1 then line:put(" · ", "dim") end
			FOOT[kinds[k]](line, m)
		end
		table.insert(out, line:gap())
	end
	return out
end

--- The line below the input, in the order of the terminal's, and under it the last request. An unknown number is `--%`
-- and has no gauge, which would look like none used. Where one row is too narrow for all, the line goes on
-- in a second one after the context; `short` ones are as many as it takes.
local function status(m, tight: boolean, short: boolean?): { any }
	local line = row():chip("🔥LIT" .. (if m.release then " v" .. m.release else ""), "night", "url(#lit)")
	local rows, turn = { line }, 0
	-- On a phone, as in short rows, a part that finds no place in its row begins the next one.
	local function part(wide: number)
		turn += 1
		if tight and (m.phone or short) and line.at + 3 + wide > PHONE + 5 then
			line = row(1)
			table.insert(rows, line)
		end
		if #line.pieces == 0 then return line end
		return line:put(" │ ", FIRE[(turn - 1) % #FIRE + 1])
	end
	local function meter(name: string, used: number?, calm: string, fill: string, size: string?, rest: string?)
		part(#name + 9 + (if size then #size + 1 else 0) + (if rest then #rest + 3 else 0)):put(name .. " ", "violet")
		if used then line:gauge(used, 4, heat(used, fill)):gap() end
		line:put((if used then string.format("%d%%", used) else "--%") .. (if size then "/" .. size else ""), if used then heat(used, calm) else "violet")
		if rest then line:put(" ↻ " .. rest, "dim") end
	end
	if m.model then part(cells(cut(m.model, 28))):put(cut(m.model, 28), "violet") end
	meter("ctx", m.percent, "violet", "url(#ctx)", m.size)
	if tight and not m.phone and not short then
		line = row(1)
		table.insert(rows, line)
	end
	meter("5h", m.five, "green", "green", nil, m.five_rest)
	meter("1w", m.week, "green", "green", nil, m.week_rest)
	if m.git then part(4 + cells(cut(m.git, 28))):put("git ", "dim"):put(cut(m.git, 28), "cyan") end
	if m.last then table.insert(rows, row(2):put("└─ " .. cut(m.last, if m.phone then PHONE else 88), "dim")) end
	return rows
end

--- The evening of a card: its name, and "-still" behind it when nothing moves.
local function sky(m: { [string]: any }): string
	local look = LOOKS[m.look]
	return (if m.club and look.sun == "cool" then "club" else look.sun) .. (if look.moves and m.motion ~= "off" then "" else "-still")
end

--- An evening as a property of the page, by day or by night. It is the same in every chat, so Tern has it once.
local function night(name: string, theme: string): string
	local colours, still = string.gsub(name, "%-still$", "")
	local evenings = EVENINGS[colours][theme]
	return string.format("html { --litgravity-%s-%s: %s; }", theme, name, picture(evening.film(evenings.sun, evenings.sea, FAINT[theme], still > 0)))
end

local BOX = 'content: ""; display: block; box-sizing: border-box; background-repeat: no-repeat;'
local SOLID = "linear-gradient(#000, #000)"
local FADE = "linear-gradient(90deg, #000 calc(100% - 24px), transparent)"
local LOW = 460 -- px; a lower chat has one row above its input and one below

-- A length in the part of the chat that Tern zooms. A phone's card keeps its size there.
local function zoomed(size: number): string
	return string.format("%.1fpx", size)
end
local function fixed(size: number): string
	return string.format("calc(%.1fpx / var(--sf-zoom, 1))", size)
end

--- The sheet of one chat and its pictures. `where` is the selector of the chat's pane, `name` that of its motion; the badges
--- in `fresh` open.
local function sheet(where: string, m: { [string]: any }, name: string, fresh: { [string]: boolean }): (string, { string })
	local look = LOOKS[m.look]
	local box: measure.Measure = m.box or measure.PHONE
	local px = if m.box then zoomed else fixed
	-- A width or a height of the pane, for the rules that ask for one.
	local function pane(size: number): string
		return string.format("%.0fpx", size * box.zoom)
	end
	-- LOW holds for every font whose card and input, 300 px without the zoom, find place in it.
	local lowest = string.format("%.0fpx", math.max(LOW, 300 * box.zoom))
	local corner_at = string.format("position: absolute; zoom: %.4f; z-index: 1; pointer-events: none; right: calc((100%% - %s) / 2);", box.zoom, box.chat)
	local moves, pace = look.moves and m.motion ~= "off", if m.motion == "subtle" then 3 else 1
	local top = row(2):chip("🔥 LIT", "night", "url(#lit)", "brand"):gap():put("· ", "dim"):put(cut(m.title, 34), look.lead)
	if m.club then top:gap():put("★ club", "gold") end
	top:gap()
	for k, lane in m.lanes do
		local own = LANE[(k - 1) % #LANE + 1]
		top:put("━━", if lane == "fail" then "red" elseif lane == "todo" then "rail" else own):gap(0.5)
	end
	local rows = body(m, look.lead)
	table.insert(rows, 1, top)
	local foot = #rows * ROW
	local high = foot + ROW
	local lower, below, close, closer = feet(m), status(m, m.phone == true), status(m, true), status(m, true, true)
	local low = #below * ROW

	-- The one row of a low chat: what waits, or how far it is.
	local short = row():chip("🔥 LIT", "night", "url(#lit)"):gap():put("· ", "dim"):put(cut(m.title, 34), look.lead)
	if m.waiting then
		short:put(" · ", "dim"):words(m.waiting, "ink", look.lead)
	elseif m.total then
		short:put(string.format(" %d/%d", m.done, m.total), "ink")
	end
	local state = m.state .. (if m.look == "idle" then " ○" elseif m.look == "done" then " ✓" elseif m.look == "rewind" then "" else " ●")
	local ends = (cells(state) + 3.4) * CELL
	local function span(list: { any }): number
		local most = 0
		for _, one in list do
			most = math.max(most, one.at)
		end
		return most * CELL + 40
	end
	local left, under, brief = span(rows), math.max(span(below), span(close), span(closer)), span({ short })
	-- The chat width under which the line takes two rows; one that never fits always does. Its last 24 px fade out.
	local need = below[1].at * CELL + 24
	local two = if need > box.most then 99999 else need - 20 + box.margin
	-- Under this one two rows are too narrow too, so it takes what it needs, as it always does on a phone.
	local few = if m.phone then 0 else math.max(close[1].at, close[2].at) * CELL + 4 + box.margin

	local card, right = where .. " .sf-dock::before", where .. " .tv-dock::before"
	local line, clock = where .. " .sf-dock::after", where .. " .tv-dock::after"
	-- Each picture is a property of the chat, by theme, and used by its name, since some rules below use the same ones.
	local pictures, named, by = {}, { dark = {}, light = {} }, "dark"
	local function own(width: number, height: number, shapes: { string }): string
		local url = picture(width, height, shapes)
		table.insert(pictures, url)
		table.insert(named[by], string.format("--litgravity-p%d: %s;", #pictures, url))
		return string.format("var(--litgravity-p%d)", #pictures)
	end

	-- What moves: the badges, the lights on the rails, and the comet of the edges.
	local badges: { glow.Badge }, lights: { glow.Light }, opens = {}, {}, false
	local movers, long, places = {}, {}, {}
	if moves then
		for k, one in rows do
			local y = (k - 1) * ROW
			for _, piece in one.pieces do
				if piece.live == "rail" then
					table.insert(lights, { x = piece.at * CELL, y = y + 9, cells = piece.wide, late = k * 0.17 })
				elseif piece.live then
					local new = fresh[piece.text] == true
					opens = opens or new
					table.insert(badges, {
						x = (piece.at - 0.9) * CELL, y = y + 1, wide = (piece.wide + 1.8) * CELL, sweep = piece.live ~= "brand", fresh = new,
						breath = if piece.live == "brand" then 0.26 elseif piece.live == "stage" then 0.22 else 0,
						fill = if piece.live == "brand" then look.pill elseif piece.live == "stage" then look.chip else { "#5fd7ff", "#5fd7ff" },
					})
				end
			end
		end
		local function mover(image: string, size: string, place: string)
			table.insert(movers, image)
			table.insert(long, size)
			table.insert(places, place)
		end
		for _, badge in badges do
			local width, height, shapes = glow.film(badge, gradient("badge", badge.fill), high)
			mover(own(width, height, shapes), px(width) .. " " .. px(height), px(badge.x) .. " " .. px(badge.y))
		end
		for _ in lights do
			mover("linear-gradient(#ffffffd9, #ffffffd9)", px(CELL) .. " 2px", glow.AWAY)
		end
		for _, comet in glow.COMETS do
			mover(comet, px(glow.COMET) .. " 2px", glow.AWAY)
		end
	end
	local function layers(before: { string }, middle: { string }, after: { string }): string
		local all = table.move(middle, 1, #middle, #before + 1, table.clone(before))
		return table.concat(table.move(after, 1, #after, #all + 1, all), ", ")
	end

	local rise = if m.box then "var(--litgravity-rise, 0px)" else "calc(var(--litgravity-rise, 0px) / var(--sf-zoom, 1))"
	local function images(theme: string): string
		by = theme
		local palette, edge = INK[theme], look.edge[theme]
		local function word(from: number): string
			return string.format('<text x="%.1f" y="14" text-anchor="end" font-weight="700" fill="%s">%s</text>', HALF - from * CELL, palette[look.lead], safe(state))
		end
		local corner = string.format('<path fill="none" stroke="%s" stroke-width="1.5" d="M13 10H10A9 9 0 0 0 1 19V%dA9 9 0 0 0 10 %dH13"/>', edge[1], foot + 1, foot + 10)
		local function words(from: { any }): string
			local shapes = draw(from, theme, look, moves)
			table.insert(shapes, corner)
			return own(left, high, shapes)
		end
		local frame = string.format('<path fill="none" stroke="%s" stroke-width="1.5" d="M%d 10H%.2fA9 9 0 0 1 %.2f 19V%dA9 9 0 0 1 %.2f %dH%d"/>', edge[3], HALF - 13, HALF - 9.75, HALF - 0.75, foot + 1, HALF - 9.75, foot + 10, HALF - 13)
		local side = own(HALF, high, { frame, word(2.6) })
		local bar = string.format("linear-gradient(90deg, %s, %s 45%%, %s)", edge[1], edge[2], edge[3])
		local out = { string.format("%s .sf-dock { --litgravity-words: %s; }", where, words(rows)) }
		for k, one in lower do
			local rule = string.format("%s { background-image: %s; } %s .sf-dock { --litgravity-base: %s; }", card, layers({ side, "var(--litgravity-words)", own(one.at * CELL, ROW, draw({ one }, theme, look)) }, movers, { bar, bar }), where, px(if #lower == 1 and #one.pieces == 0 then 12 else one.at * CELL))
			-- The one before needs its width, the corner and a piece of the edge.
			table.insert(out, if k == 1 then rule else string.format("@container litgravity (width < %s) { %s }", pane(lower[k - 1].at * CELL + 4 + box.margin), rule))
		end
		table.insert(out, string.format("%s { background-image: var(--litgravity-%s-%s); } %s { background-image: %s; }", right, theme, sky(m), line, own(under, low, draw(below, theme, look))))
		table.insert(out, string.format("@container litgravity (width < %s) and (height >= %s) { %s { background-image: %s; } }", pane(two), lowest, line, own(under, #close * ROW, draw(close, theme, look))))
		if few > 0 then
			table.insert(out, string.format("@container litgravity (width < %s) and (height >= %s) { %s { background-image: %s; } }", pane(few), lowest, line, own(under, #closer * ROW, draw(closer, theme, look))))
		end
		local shown, says = own(brief, ROW, draw({ short }, theme, look)), own(HALF, ROW, { word(1) })
		table.insert(out, string.format("@container litgravity (height < %s) { %s }", lowest,
			if m.phone then string.format("%s { background-image: %s, %s; }", card, shown, says) else string.format("%s { background-image: %s; } %s { background-image: %s; }", card, shown, right, says)))
		-- The LIT picture stands in the room above the card, where its left end is.
		if m.empty or m.began then
			local across, tall, shapes = mark.draw(theme, palette.ink, m.release, if m.empty then nil else safe(m.began))
			-- `100%` of a picture's place leaves the picture out, so its width goes on top.
			local left = string.gsub(if box.rest then string.format("calc(100%% - %s - %s)", box.part, box.rest) else string.format("calc((100%% - %s) / 2)", box.part), "100%%", { ["100%"] = string.format("(100%% + %s)", px(across)) })
			table.insert(out, string.format("@container litgravity (height >= %s) { %s .tv-dock { --litgravity-rise: %dpx; } %s .sf-dock { padding-top: %s !important; background: %s %s calc(-1 * %s) / %s %s no-repeat content-box border-box; } }",
				pane(mark.LEAST), where, tall + mark.GAP, where, rise, own(across, tall, shapes), left, rise, px(across), px(tall)))
		end
		return table.concat(out, "\n")
	end

	-- Where the words of a row end: before the evening, the tool that runs, or the frame. The edges and
	-- the right side of the frame are never cut; that strip is as wide as its line.
	local masks, sizes, spots = { SOLID, SOLID, SOLID }, { "100% " .. px(ROW), "100% " .. px(ROW), px(1.5) .. " 100%" }, { "0 0", "0 " .. px(foot), "100% 0" }
	for k = 1, #rows - 1 do
		local free = if k * ROW >= foot - 60 then "var(--litgravity-aside)" else "16px"
		if k == 2 and m.tool then
			free ..= string.format(" + %.1fpx", (cells(m.tool) + 12) * CELL)
		end
		table.insert(masks, FADE)
		table.insert(sizes, string.format(if m.box then "calc(100%% - (%s)) %s" else "calc(100%% - (%s) / var(--sf-zoom, 1)) %s", free, px(ROW)))
		table.insert(spots, "0 " .. px(k * ROW))
	end

	-- The evening shows where no words are: each of its rows begins behind those of the card's row. The tool's row has none.
	local dusk, heights, tops = {}, {}, {}
	for k = 1, 3 do
		local n = #rows - 3 + k
		local words = if n == 3 and m.tool then 9999 else rows[n].at * CELL + 10
		dusk[k] = string.format("linear-gradient(90deg, transparent min(%.0fpx, calc(100%% - %dpx)), #000 min(%.0fpx, calc(100%% - %dpx)))", words, evening.SIDE - 10, words + 14, evening.SIDE - 20)
		heights[k] = "100% 20px"
		tops[k] = string.format("0 %dpx", (k - 1) * ROW)
	end

	-- In a low chat the state stands in the second box, so the words can fade before it. On a phone that box begins higher
	-- than the card, so there the card has both, and the words are cut.
	local lone = if m.phone
		then string.format("%s { height: %s; background-size: %s %s, %s %s; background-position: 0 0, 100%% 0; background-origin: border-box; background-clip: content-box, border-box; padding-right: %s; mask-image: none; }", card, px(ROW), px(brief), px(ROW), px(HALF), px(ROW), px(ends))
		else string.format("%s { height: %s; background-size: %s %s; background-position: 0 0; mask-image: linear-gradient(90deg, #000 calc(100%% - %s), transparent calc(100%% - %s)); mask-size: 100%% 100%%; mask-position: 0 0; animation: none; } %s { display: block; top: 0; width: %dpx; height: %dpx; background-size: auto; mask-image: none; animation: none; }",
			card, px(ROW), px(brief), px(ROW), px(ends + 20), px(ends), right, HALF, ROW)

	local from = top.at * CELL
	-- The state with the right side of the frame, the words and the lower edge's facts; what moves; the free piece of each edge.
	local before, after = { "100% 0", "0 0", "0 " .. px(foot) }, { px(from) .. " " .. px(9.2), "var(--litgravity-base) " .. px(foot + 9.2) }
	return table.concat({
		-- Tern leaves 24 px above the input's part. The card stands there, so both its halves start at the same height.
		string.format("%s .tn-body { container: litgravity / size; } %s .tv-dock { --litgravity-aside: %dpx; } %s .sf-dock { padding-top: %s; }", where, where, evening.SIDE, where, rise),
		string.format("%s { %s width: %s; height: %s; margin: 0 %s %s auto;", card, BOX, box.part, px(high), box.rest or "auto", px(14)),
		string.format("background-size: %s;", layers({ px(HALF) .. " " .. px(high), px(left) .. " " .. px(high), "var(--litgravity-base) " .. px(ROW) }, long, { string.format("calc(100%% - %s) 1.5px", px(from + ends)), string.format("calc(100%% - var(--litgravity-base) - %s) 1.5px", px(12)) })),
		string.format("background-position: %s; %s", layers(before, places, after), if moves then glow.play(name, opens, pace) else ""),
		string.format("mask-image: %s; mask-size: %s; mask-position: %s; mask-repeat: no-repeat; }", table.concat(masks, ", "), table.concat(sizes, ", "), table.concat(spots, ", ")),
		if moves then glow.keyframes(name, before, badges, lights, after, high, { from = from, ends = ends, foot = foot }, px) else "",
		string.format("%s { %s %s top: calc(%dpx + var(--litgravity-rise, 0px)); width: %s; height: %dpx; background-size: %dpx; background-position: 100%% 0; mask-image: %s; mask-size: %s; mask-position: %s; mask-repeat: no-repeat; %s }", right, BOX, corner_at, foot - 60, box.chat, evening.HIGH, evening.WIDE, table.concat(dusk, ", "), table.concat(heights, ", "), table.concat(tops, ", "), if moves then evening.play(pace) else ""),
		string.format("@media (prefers-reduced-motion: reduce) { %s, %s { animation: none; } }", card, right),
		string.format("%s { %s width: %s; height: %s; margin: %s %s 0 auto; background-size: %s %s; mask-image: %s; }", line, BOX, box.part, px(low), px(6), box.rest or "auto", px(under), px(low), FADE),
		string.format("@container litgravity (width < %s) and (height >= %s) { %s { height: %s; background-size: %s %s; } }", pane(two), lowest, line, px(#close * ROW), px(under), px(#close * ROW)),
		string.format("@container litgravity (width < %s) and (height >= %s) { %s { height: %s; background-size: %s %s; } }", pane(few), lowest, line, px(#closer * ROW), px(under), px(#closer * ROW)),
		-- Little width: no evening. Little height: one row for the card and one for the status line.
		string.format("@container litgravity (width < %s) { %s .tv-dock { --litgravity-aside: 16px; } %s { display: none; } }", pane(NARROW - 44 + box.margin), where, right),
		string.format("@container litgravity (height < %s) { %s %s { height: %s; } %s { display: none; } }", lowest, lone, line, px(ROW), clock),
		images("dark"),
		string.format("@media (prefers-color-scheme: light) { %s }", images("light")),
		string.format("%s .tv-dock { %s }", where, table.concat(named.dark, " ")),
		string.format("@media (prefers-color-scheme: light) { %s .tv-dock { %s } }", where, table.concat(named.light, " ")),
	}, "\n"), pictures
end

--- The tool with its clock, beside the task: a turning sign for what runs now, `›` for the last one that came back.
--- With two helpers the evening stands below that row.
local function clock(where: string, model: any, tool: { name: string, at: number, running: boolean }, now: number): string
	local all = math.max(0, now - tool.at)
	local h, m, s = all // 3600, all // 60 % 60, all % 60
	local time = if h > 0 then string.format("%d:%02d:%02d", h, m, s) else string.format("%d:%02d", m, s)
	local name = string.gsub(tool.name, "%c", " ")
	local stop = 2 + cells(name)
	local function ink(theme: string): string
		local p = INK[theme]
		return string.format("background: linear-gradient(90deg, %s 0 2ch, %s 2ch %.2fch, %s %.2fch); background-clip: text;", p.cyan, p.ink, stop, p.dim, stop)
	end
	local at, box = where .. " .tv-dock::after", (model.box or measure.PHONE) :: measure.Measure
	return string.format('%s { content: "%s %s · %s"; position: absolute; zoom: %.4f; z-index: 1; pointer-events: none; top: calc(%dpx + var(--litgravity-rise, 0px)); right: calc((100%% - %s) / 2 + %s); white-space: pre; font: 500 12px/20px var(--mono); color: transparent; %s } @media (prefers-color-scheme: light) { %s { %s } }',
		at, if tool.running then SPIN[now % #SPIN + 1] else "›", string.gsub(name, '[\\"]', "\\%0"), time, box.zoom, 2 * ROW, box.chat, if #model.helpers < 2 then "var(--litgravity-aside)" else "16px", ink("dark"), at, ink("light"))
end

return { sheet = sheet, clock = clock, sky = sky, night = night, keyframes = evening.keyframes }
