-- Draws the LIT card above a chat's input and the status line below it, as a style sheet for that chat's pane. Tern gives a
-- plugin no place inside a chat, but generated content stands in its flow: it moves with the input, covers nothing and is
-- gone with the sheet. It has one colour for all its letters, so the letters are in pictures; only the clock is text.

local evening = require("./evening")

local CELL = 7.2 -- px, a cell of the 12 px mono face
local ROW = 20
local MOST = 720 -- px, as wide as the card gets
local HALF = 380 -- px, the picture at the right end: the state and the frame
local ASIDE = 186 -- px the evening takes with its margin
local TIGHT = 700 -- px; a narrower chat gets shorter rows, and one under NARROW no evening
local NARROW = 560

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

-- By look: the leading ink, the chip of the stage at work, the LIT pill, for each theme the edge from left to right and the
-- sun's three stripes with the sea from under the sun outward, and whether the evening moves.
local NEON = { dark = { "#ff2d95", "#b48cff", "#5fd7ff" }, light = { "#e0247f", "#8a5cf0", "#1c9ccb" } }
local GOLD = { dark = { "#ffaf3c", "#ffd080", "#ffaf3c" }, light = { "#d08a1c", "#e8b04e", "#d08a1c" } }
local function both(evening) return { dark = evening, light = evening } end
local COOL = both({ sun = { "#7dcfff", "#7aa2f7", "#c890dc" }, sea = { "#f7768e", "#bb9af7", "#7aa2f7", "#7dcfff", "#3d59a1" } })
local WARM = both({ sun = { "#ffc95a", "#ffaf3c", "#e08a1e" }, sea = { "#ffd98a", "#ffaf3c", "#e08a1e", "#9a6420", "#5a4020" } })
local MINT = both({ sun = { "#d6f5aa", "#96e696", "#6bdb8f" }, sea = { "#d6f5aa", "#6bdb8f", "#5fd7ff", "#7aa2f7", "#3d59a1" } })
local CLUB = both({ sun = { "#ffe882", "#ffd24a", "#daa520" }, sea = { "#ffec96", "#ffd24a", "#daa520", "#a0782a", "#604a22" } })
local NIGHT = {
	dark = { sun = { "#466f82", "#46587f", "#6b5276" }, sea = { "#6b5276", "#5d5c86", "#46587f", "#466f82", "#30405e" } },
	light = { sun = { "#bfe0ee", "#bccaec", "#e0cbe6" }, sea = { "#e0cbe6", "#c9bfe2", "#bccaec", "#bfe0ee", "#a9b8d6" } },
}
local FAINT = { dark = "#30363d", light = "#d5dae2" }
local BRAND, SKY = { "#7dcfff", "#7aa2f7", "#bb9af7", "#f7768e" }, { "#b48cff", "#5fd7ff" }
local LOOKS = {
	work = { moves = true, lead = "cyan", chip = SKY, pill = BRAND, edge = NEON, sun = COOL },
	review = { moves = true, lead = "cyan", chip = SKY, pill = BRAND, edge = NEON, sun = COOL },
	idle = {
		lead = "dim", chip = SKY, pill = BRAND,
		edge = { dark = { "#82305a", "#67578c", "#3f7286" }, light = { "#d9a3bf", "#b9a9dc", "#9cc4d4" } },
		sun = NIGHT,
	},
	turn = { lead = "amber", chip = { "#ff9a3c", "#ffc95a" }, pill = { "#ffc95a", "#ffaf3c" }, edge = GOLD, sun = WARM, warm = true },
	paused = { lead = "amber", chip = { "#c9a063", "#dcbb84" }, pill = BRAND, edge = GOLD, sun = WARM, warm = true },
	done = {
		lead = "green", chip = { "#5fd7ff", "#6bdb8f" }, pill = BRAND,
		edge = { dark = { "#5fd7ff", "#6bdb8f", "#5fd7ff" }, light = { "#1c9ccb", "#2ca45c", "#1c9ccb" } },
		sun = MINT,
	},
	rewind = { moves = true, lead = "violet", chip = { "#ff6337", "#ffd23c", "#6bdb8f", "#5fd7ff" }, pill = { "#ff2d95", "#ff6337", "#ffd23c", "#6bdb8f", "#5fd7ff" }, edge = { dark = { "#ff2d95", "#ffd23c", "#9b6bff" }, light = { "#ff2d95", "#d9a400", "#9b6bff" } }, sun = COOL },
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
function Row.put(self: any, text: string, ink: string, fill: string?)
	local all = cells(text)
	table.insert(self.pieces, { text = text, ink = ink, at = self.at, wide = all, fill = fill })
	self.at += all
	return self
end
function Row.chip(self: any, text: string, ink: string, fill: string)
	return self:gap():put(text, ink, fill):gap()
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

local ESCAPES = { ["&"] = "&amp;", ["<"] = "&lt;", [">"] = "&gt;" }
local function safe(text: string): string
	return (string.gsub(string.gsub(text, "%c", " "), "[&<>]", ESCAPES))
end

local function picture(width: number, height: number, shapes: { string }): string
	local svg = string.format('<svg xmlns="http://www.w3.org/2000/svg" width="%.1f" height="%d" font-family="Ioskeley Mono Term, SF Mono, Menlo, Consolas, monospace" font-size="12" font-weight="500" xml:space="preserve">%s</svg>', width, height, table.concat(shapes))
	return 'url("data:image/svg+xml,' .. string.gsub(svg, '[%%#<>"]', function(letter)
		return string.format("%%%02X", string.byte(letter))
	end) .. '")'
end

local function gradient(id: string, colours: { string }): string
	local stops = {}
	for k, colour in colours do
		stops[k] = string.format('<stop offset="%.2f" stop-color="%s"/>', (k - 1) / (#colours - 1), colour)
	end
	return string.format('<linearGradient id="%s">%s</linearGradient>', id, table.concat(stops))
end

--- The shapes and letters of some rows in one theme.
local function draw(rows: { any }, theme: string, look: any): { string }
	local palette = INK[theme]
	local out = { "<defs>", gradient("lit", look.pill), gradient("now", look.chip), gradient("ctx", { "#8f6bff", "#b48cff" }), gradient("task", if look.warm then { "#ff6337", "#ffaf3c" } else { "#ff2d95", "#b48cff", "#5fd7ff" }), "</defs>" }
	for k, one in rows do
		local y = (k - 1) * ROW
		for n, piece in one.pieces do
			local x, width = piece.at * CELL, piece.wide * CELL
			local fill = palette[piece.fill] or piece.fill
			if piece.percent then
				table.insert(out, string.format('<clipPath id="g%d-%d"><rect x="%.1f" y="%d" width="%.1f" height="11" rx="5.5"/></clipPath><g clip-path="url(#g%d-%d)"><rect x="%.1f" y="%d" width="%.1f" height="11" fill="%s"/><rect x="%.1f" y="%d" width="%.1f" height="11" fill="%s"/></g>',
					k, n, x, y + 5, width, k, n, x, y + 5, width, palette.track, x, y + 5, width * piece.percent / 100, fill))
				continue
			end
			if fill then
				table.insert(out, string.format('<rect x="%.1f" y="%d" width="%.1f" height="18" rx="9" fill="%s"/>', x - CELL * 0.9, y + 1, width + CELL * 1.8, fill))
			end
			table.insert(out, string.format('<text x="%.1f" y="%d" fill="%s">%s</text>', x, y + 14, palette[piece.ink], safe(piece.text)))
		end
	end
	return out
end

local function heat(percent: number, calm: string): string
	return if percent >= 90 then "red" elseif percent >= 70 then "amber" else calm
end

local function path(line, stages, tight: boolean)
	local rail = if tight then "─" else "──"
	if not stages then
		return line:put("○ PLAN", "dim"):gap():put(rail, "rail"):gap():put("○ WORK", "dim"):gap():put(rail, "rail"):gap():put("○ REVIEW", "dim")
	end
	for k, stage in stages do
		local own = FIRE[(k - 1) % #FIRE + 1]
		if k > 1 then
			line:gap():put(rail, if stages[k - 1].state == "done" then FIRE[(k - 2) % #FIRE + 1] else "rail"):gap()
		end
		if stage.state == "now" then
			line:chip(stage.name, "night", "url(#now)")
		elseif stage.state == "done" then
			line:put(stage.name .. " ✓", own)
		else
			line:put(stage.name, "dim")
		end
	end
	return line
end

local function skills(line, m)
	if m.skills then
		line:put("skills", "dim"):gap()
		for k, skill in m.skills do
			if k > 1 then line:gap() end
			line:chip(skill.id, if skill.now then "night" else "chipink", if not skill.now then "chip" elseif m.look == "turn" then "#ffc95a" else "#5fd7ff")
		end
	elseif m.note then
		line:words(m.note, "dim", "cyan")
	end
	return line
end

local function step(line, m, lead: string, tight: boolean)
	if not tight and (m.total or m.waiting or m.next or (m.note and m.skills)) then line:put("└ ", "dim") end
	if m.total then
		if not tight then line:put("task ", "dim") end
		line:put(string.format("%d/%d", m.done, m.total), "ink"):gap()
		if not tight then line:gauge(100 * m.done / m.total, 6, if m.look == "done" then "green" else "url(#task)"):gap() end
	end
	if m.waiting then
		line:words(m.waiting, "ink", lead)
	elseif m.next then
		line:put(if tight then "▸ " else "next ▸ ", "dim"):put(m.next, "ink")
	elseif m.note and m.skills then
		line:words(m.note, "dim", lead)
	end
	return line
end

local function helpers(rows: { any }, m, tight: boolean)
	-- The states stand under each other, behind the gauges when any helper has a count.
	local names, long = if tight then 18 else 24, if tight then 3 else 5
	local gauges = 9 + names
	local states = gauges
	for _, one in m.helpers do
		if one.total then states = gauges + long + 7 end
	end
	for k, one in m.helpers do
		local sign = HELPER[one.state] or HELPER.running
		local line = row(2):put(if k == #m.helpers then "└─ " else "├─ ", "dim"):put(sign[1] .. " ", sign[2]):put(cut(one.name, names), "ink")
		if one.total then
			line:to(gauges):gauge(100 * one.done / one.total, long, "green"):gap():put(string.format("%d/%d", one.done, one.total), "ink"):gap()
		end
		line:to(states):put(one.state, sign[2])
		if one.time then line:put(" · " .. one.time, "dim") end
		if k == #m.helpers and m.more > 0 then line:gap(2):put(string.format("+%d more", m.more), "dim") end
		table.insert(rows, line)
	end
end

-- The rows between the two edges.
local function body(m, lead: string, tight: boolean): { any }
	local rows = { path(row(2), m.stages, tight) }
	if m.total or m.waiting or m.next or m.tool or (m.note and m.skills) then
		table.insert(rows, step(row(2), m, lead, tight))
	end
	helpers(rows, m, tight)
	table.insert(rows, skills(row(2), m))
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
	for most = #kinds, math.min(1, #kinds), -1 do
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
-- and has no gauge, which would look like none used.
local function status(m, tight: boolean): { any }
	local line = row():chip("🔥LIT" .. (if m.release then " v" .. m.release else ""), "night", "url(#lit)")
	local turn = 0
	local function part()
		turn += 1
		return line:put(" │ ", FIRE[(turn - 1) % #FIRE + 1])
	end
	local function meter(name: string, used: number?, calm: string, fill: string, size: string?)
		part():put(name .. " ", "violet")
		if used and not (tight and name ~= "ctx") then line:gauge(used, 4, heat(used, fill)):gap() end
		line:put((if used then string.format("%d%%", used) else "--%") .. (if size then "/" .. size else ""), if used then heat(used, calm) else "violet")
	end
	if m.model then part():put(cut(m.model, 28), "violet") end
	meter("ctx", m.percent, "violet", "url(#ctx)", m.size)
	meter("5h", m.five, "green", "green")
	meter("1w", m.week, "green", "green")
	if m.git then part():put("git ", "dim"):put(cut(m.git, 28), "cyan") end
	return if m.last then { line, row(2):put("└─ " .. m.last, "dim") } else { line }
end

-- A film is the same for every chat of a look, so it is drawn once and kept.
local films: { [string]: string } = {}
local function film(colours, theme: string, still: boolean): string
	local key = table.concat({ table.concat(colours[theme].sun), theme, tostring(still) }, " ")
	if not films[key] then
		films[key] = picture(evening.film(colours[theme].sun, colours[theme].sea, FAINT[theme], still))
	end
	return films[key]
end

local BOX = 'content: ""; display: block; box-sizing: border-box; background-repeat: no-repeat;'
local SOLID = "linear-gradient(#000, #000)"
local CLEAR = "linear-gradient(90deg, transparent 104px, #000 116px)" -- the evening's left end, where words may stand
local FADE = "linear-gradient(90deg, #000 calc(100% - 24px), transparent)"
local CORNER = string.format("position: absolute; z-index: 1; pointer-events: none; right: max(12px, calc(50%% - %dpx));", MOST / 2)

-- Tern zooms a chat's text by itself; the card keeps its size.
local function px(size: number): string
	return string.format("calc(%.1fpx / var(--sf-zoom, 1))", size)
end

--- The sheet of one chat and its pictures. `where` is the selector of the chat's pane.
local function sheet(where: string, m: { [string]: any }): (string, { string })
	local look = LOOKS[m.look]
	local moves = look.moves and m.motion ~= "off"
	local colours = if m.club and look.sun == COOL then CLUB else look.sun
	local top = row(2):chip("🔥 LIT", "night", "url(#lit)"):gap():put("· ", "dim"):put(cut(m.title, 34), look.lead)
	if m.club then top:gap():put("★ club", "gold") end
	if m.age then top:gap():put(m.age, "dim") end
	top:gap()
	for k, lane in m.lanes do
		local own = LANE[(k - 1) % #LANE + 1]
		top:put("━━", if lane == "fail" then "red" elseif lane == "todo" then "rail" else own):gap(0.5)
	end
	local rows, tight = body(m, look.lead, false), body(m, look.lead, true)
	table.insert(rows, 1, top)
	table.insert(tight, 1, top)
	local foot = #rows * ROW
	local high = foot + ROW
	local lower, below, close = feet(m), status(m, false), status(m, true)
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
	local left, under, brief = math.max(span(rows), span(tight)), math.max(span(below), span(close)), span({ short })

	local card, right = where .. " .sf-dock::before", where .. " .tv-dock::before"
	local line, clock = where .. " .sf-dock::after", where .. " .tv-dock::after"
	local pictures = {}
	local function own(width: number, height: number, shapes: { string }): string
		local url = picture(width, height, shapes)
		table.insert(pictures, url)
		return url
	end
	local function images(theme: string): string
		local palette, edge = INK[theme], look.edge[theme]
		local function word(from: number): string
			return string.format('<text x="%.1f" y="14" text-anchor="end" fill="%s">%s</text>', HALF - from * CELL, palette[look.lead], safe(state))
		end
		local corner = string.format('<path fill="none" stroke="%s" stroke-width="1.5" d="M13 10H10A9 9 0 0 0 1 19V%dA9 9 0 0 0 10 %dH13"/>', edge[1], foot + 1, foot + 10)
		local function words(from: { any }): string
			local shapes = draw(from, theme, look)
			table.insert(shapes, corner)
			return own(left, high, shapes)
		end
		local frame = string.format('<path fill="none" stroke="%s" stroke-width="1.5" d="M%d 10H%dA9 9 0 0 1 %d 19V%dA9 9 0 0 1 %d %dH%d"/>', edge[3], HALF - 13, HALF - 10, HALF - 1, foot + 1, HALF - 10, foot + 10, HALF - 13)
		local sky = film(colours, theme, not moves)
		table.insert(pictures, sky)
		local side = own(HALF, high, { frame, word(2.6) })
		local bar = string.format("linear-gradient(90deg, %s, %s 45%%, %s)", edge[1], edge[2], edge[3])
		local out = { string.format("%s .sf-dock { --litgravity-words: %s; } @container litgravity (width < %dpx) { %s .sf-dock { --litgravity-words: %s; } }", where, words(rows), TIGHT, where, words(tight)) }
		for k, one in lower do
			local rule = string.format("%s { background-image: var(--litgravity-words), %s, %s, %s, %s; } %s .sf-dock { --litgravity-base: %s; }", card, side, own(one.at * CELL, ROW, draw({ one }, theme, look)), bar, bar, where, px(if #lower == 1 and #one.pieces == 0 then 12 else one.at * CELL))
			-- The one before needs its width, the corner and a piece of the edge.
			table.insert(out, if k == 1 then rule else string.format("@container litgravity (width < %.0fpx) { %s }", lower[k - 1].at * CELL + 48, rule))
		end
		table.insert(out, string.format("%s { background-image: %s; } %s { background-image: %s; }", right, sky, line, own(under, low, draw(below, theme, look))))
		table.insert(out, string.format("@container litgravity (width < %dpx) { %s { background-image: %s; } }", TIGHT, line, own(under, low, draw(close, theme, look))))
		table.insert(out, string.format("@container litgravity (height < 460px) { %s { background-image: %s; } %s { background-image: %s; } }", card, own(brief, ROW, draw({ short }, theme, look)), right, own(HALF, ROW, { word(1) })))
		return table.concat(out, "\n")
	end

	-- Where the words of a row end: before the evening, the tool that runs, or the frame. The edges are never cut.
	local masks, sizes, spots = { SOLID, SOLID, SOLID }, { "100% " .. px(ROW), "100% " .. px(ROW), px(14) .. " 100%" }, { "0 0", "0 " .. px(foot), "100% 0" }
	for k = 1, #rows - 1 do
		local free = if k * ROW >= foot - 60 then "var(--litgravity-aside)" else "16px"
		if k == 2 and m.tool then
			free ..= string.format(" + %.1fpx", (cells(m.tool) + 12) * CELL)
		end
		table.insert(masks, FADE)
		table.insert(sizes, string.format("calc(100%% - (%s) / var(--sf-zoom, 1)) %s", free, px(ROW)))
		table.insert(spots, "0 " .. px(k * ROW))
	end

	local from = top.at * CELL
	return table.concat({
		-- Tern leaves 24 px above the input's part. The card stands there, so both its halves start at the same height.
		string.format("%s .tn-body { container: litgravity / size; } %s .tv-dock { --litgravity-aside: %dpx; } %s .sf-dock { padding-top: 0; }", where, where, ASIDE, where),
		string.format("%s { %s width: calc(100%% - 24px); max-width: %s; height: %s; margin: 0 auto %s;", card, BOX, px(MOST), px(high), px(14)),
		-- The words, the state with the right side of the frame, the lower edge's facts, and the free piece of each edge.
		string.format("background-size: %s %s, %s %s, var(--litgravity-base) %s, calc(100%% - %.1fpx / var(--sf-zoom, 1)) 1.5px, calc(100%% - var(--litgravity-base) - %s) 1.5px;", px(left), px(high), px(HALF), px(high), px(ROW), from + ends, px(12)),
		string.format("background-position: 0 0, 100%% 0, 0 %s, %s %s, var(--litgravity-base) %s;", px(foot), px(from), px(9.2), px(foot + 9.2)),
		string.format("mask-image: %s; mask-size: %s; mask-position: %s; mask-repeat: no-repeat; }", table.concat(masks, ", "), table.concat(sizes, ", "), table.concat(spots, ", ")),
		-- Only the sea may reach out to the skills, and only as far as they leave it room.
		string.format("%s { %s %s top: %dpx; width: %dpx; height: %dpx; mask-image: %s, %s; mask-size: 100%% 40px, 100%% 18px; mask-position: 0 0, 0 40px; mask-repeat: no-repeat; %s }", right, BOX, CORNER, foot - 60, evening.WIDE, evening.HIGH, CLEAR, SOLID, if moves then evening.play(m.motion == "subtle") else ""),
		string.format("@container litgravity (width < %.0fpx) { %s { mask-image: %s, %s; } }", math.max(rows[#rows].at, tight[#tight].at) * CELL + evening.WIDE + 40, right, CLEAR, CLEAR),
		string.format("@media (prefers-reduced-motion: reduce) { %s { animation: none; } }", right),
		string.format("%s { %s width: calc(100%% - 24px); max-width: %s; height: %s; margin: %s auto 0; background-size: %s %s; mask-image: %s; }", line, BOX, px(MOST), px(low), px(6), px(under), px(low), FADE),
		-- Little width: no evening. Little height: one row for the card and one for the status line.
		string.format("@container litgravity (width < %dpx) { %s .tv-dock { --litgravity-aside: 16px; } %s { display: none; } }", NARROW, where, right),
		string.format("@container litgravity (height < 460px) { %s { height: %s; background-size: %s %s; background-position: 0 0; mask-image: linear-gradient(90deg, #000 calc(100%% - %.1fpx), transparent calc(100%% - %.1fpx)); mask-size: 100%% 100%%; mask-position: 0 0; } %s { display: block; top: 0; width: %dpx; height: %dpx; mask-image: none; animation: none; } %s { height: %s; } %s { display: none; } }",
			card, px(ROW), px(brief), px(ROW), ends + 20, ends, right, HALF, ROW, line, px(ROW), clock),
		images("dark"),
		string.format("@media (prefers-color-scheme: light) { %s }", images("light")),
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
	local at = where .. " .tv-dock::after"
	return string.format('%s { content: "%s %s · %s"; position: absolute; z-index: 1; pointer-events: none; top: %dpx; right: calc(max(12px, calc(50%% - %dpx)) + %s); white-space: pre; font: 500 12px/20px var(--mono); color: transparent; %s } @media (prefers-color-scheme: light) { %s { %s } }',
		at, if tool.running then SPIN[now % #SPIN + 1] else "›", string.gsub(name, '[\\"]', "\\%0"), time, 2 * ROW, MOST / 2, if #model.helpers < 2 then "var(--litgravity-aside)" else "16px", ink("dark"), at, ink("light"))
end

return { sheet = sheet, clock = clock, keyframes = evening.keyframes }
