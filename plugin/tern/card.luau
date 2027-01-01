-- Draws the LIT card above a chat's input and the status line below it, as a style sheet for that chat's pane. Tern gives a
-- plugin no place inside a chat, but generated content stands in its flow: it moves with the input, covers nothing and is
-- gone with the sheet. It has one colour for all its letters, so the letters are in pictures; only the clock is text.
-- It looks as on agy's own screen (plugin/hud/card.mjs), cell by cell (grid.luau), in the font the user chose for Tern.

local evening = require("./evening")
local glow = require("./glow")
local grid = require("./grid")
local mark = require("./mark")
local measure = require("./measure")

local CELL, ROW = grid.CELL, grid.ROW
local cells, cut, row = grid.cells, grid.cut, grid.row
local HEAD, TAIL = -3.75, 3.05 -- px that the cells move left and right, so that the frame's lines are the card's own ends
local HALF = 46 -- cells, the picture at the right end: the state and the frame
local PHONE = 43 -- cells; the words that fit in a row on a phone
local TOOL = 18 -- cells for the tool beside the sun, at the least
local MOST = 30 -- and at the most
local TITLE = 16 -- cells the next row's title keeps beside the number of blocked ones

local INK = {
	dark = {
		ink = "#e8ecf4", dim = "#767e89", rail = "#46505c", track = "#2a2340", chip = "#2d333b", chipink = "#adb5bf", night = "#0b0f14", last = "#a8a8a8",
		flame = "#ff6337", rose = "#ff4c66", pink = "#ff2d95", plum = "#d85cd0", violet = "#b48cff", cyan = "#5fd7ff", green = "#6bdb8f", amber = "#ffaf3c", red = "#ff5f5f", gold = "#ffd24a",
		lilac = "#d787ff", mint = "#2fd6a0", sun = "#ffcc44", coral = "#ff5566",
	},
	light = {
		ink = "#1f2430", dim = "#5f6672", rail = "#c3cad4", track = "#ddd6ee", chip = "#e4e6ea", chipink = "#40474f", night = "#0b0f14", last = "#5f6672",
		flame = "#bd3f0b", rose = "#c02a42", pink = "#c0186b", plum = "#93309e", violet = "#6a3fd1", cyan = "#006f99", green = "#17783f", amber = "#9a5b00", red = "#c42f2f", gold = "#8a6400",
		lilac = "#8a35c4", mint = "#17783f", sun = "#9a5b00", coral = "#c42f2f",
	},
}
local FIRE = { "flame", "rose", "pink", "plum", "violet", "cyan" } -- the stages
-- The status line: its bars after the first one, and for each level of a limit its number and its gauge.
local BARS = { "#ff2d95", "#ff66bb", "#b48cff", "#8fb0ff", "#00e5ff" }
local LEVELS = {
	calm = { "lilac", { "#b48cff", "#d787ff" } }, green = { "mint", { "#2fd6a0", "#6bf0c8" } },
	amber = { "sun", { "#ffcc44", "#ff8833" } }, red = { "coral", { "#ff5566", "#ff2d95" } },
}

-- By look: the leading ink, the pill of the stage at work, the LIT pill, for each theme the edge from left to right, the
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
		dark = { sun = { "#5f89a5", "#5d75a2", "#816d96" }, sea = { "#966172", "#7b71a2", "#5d75a2", "#5f89a5", "#42547b" } },
		light = { sun = { "#bfe0ee", "#bccaec", "#e0cbe6" }, sea = { "#e0cbe6", "#c9bfe2", "#bccaec", "#bfe0ee", "#a9b8d6" } },
	},
}
local GAP = { dark = "#0b0f14" } -- between the bands of the sun; by day the window shows there
local SPIN = { "-", "\\\\", "|", "/" } -- as text of a sheet
local BRAND, SKY = { "#7dcfff", "#7aa2f7", "#bb9af7", "#f7768e" }, { "#b48cff", "#5fd7ff" }
local LOOKS = {
	work = { moves = true, lead = "cyan", chip = SKY, pill = BRAND, edge = NEON, sun = "cool" },
	review = { moves = true, lead = "cyan", chip = SKY, pill = BRAND, edge = NEON, sun = "cool" },
	idle = {
		lead = "dim", chip = SKY, pill = BRAND,
		edge = { dark = { "#ac3d7b", "#8371b6", "#549ab6" }, light = { "#d9a3bf", "#b9a9dc", "#9cc4d4" } },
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

local function level(percent: number, calm: string): string
	return if percent >= 90 then "red" elseif percent >= 70 then "amber" else calm
end

-- The stages in their order, with rails `long` cells long. `room` is how many cells a phone's row holds: what does not fit
-- goes on in the next row.
local function path(m, long: number, room: number?): { any }
	local stages = m.stages
	local line = row(2)
	local rows = { line }
	if not stages then
		local rail = string.rep("━", long)
		line:put("○ PLAN ", "dim"):put(rail, "rail"):put(" ○ WORK ", "dim"):put(rail, "rail"):put(" ○ REVIEW", "dim")
		return rows
	end
	for k, stage in stages do
		local own = FIRE[(k - 1) % #FIRE + 1]
		if k > 1 then
			if room and line.at + 4 + cells(stage.name) + (if stage.state == "now" or stage.state == "done" then 2 else 0) > room then
				line = row(2)
				table.insert(rows, line)
			else
				line:gap()
			end
			if stages[k - 1].state == "done" then
				-- From the colour of one stage to that of the next; a light walks the last one.
				local from = line.at
				for at = 1, long do
					line:put("━", { FIRE[(k - 2) % #FIRE + 1], own, (at - 0.5) / long })
				end
				if stage.state == "now" then line.pieces[#line.pieces].rail = { at = from, wide = long } end
			else
				line:put(string.rep("─", long), "rail")
			end
			line:gap()
		end
		if stage.state == "now" then
			line:pill(stage.name, LOOKS[m.look].chip, "night", "stage")
		elseif stage.state == "done" then
			line:put(stage.name .. " ✓", own)
		else
			line:put(stage.name, "dim")
		end
	end
	return rows
end

local function skills(line, m, limit: number)
	if m.skills then
		line:put("skills", "dim")
		for _, skill in m.skills do
			local id = cut(skill.id, limit - line.at - 3)
			if id == "…" or cells(id) < 4 and id ~= skill.id then break end
			line:gap():pill(id, if skill.now then { if m.look == "turn" then "#ffc95a" else "#5fd7ff" } else { "chip" }, if skill.now then "night" else "chipink", if skill.now then "skill" else nil)
		end
	elseif m.note then
		line:words(m.note, "dim", "cyan")
	end
	return line
end

-- Words that are cut when they find no room; the first eight cells keep their place in a narrower card too. With `bright`
-- those between backticks stand out.
local function words(line, text: string, limit: number, ink: string, bright: string?)
	line.least = line.at + math.min(8, cells(text))
	if not bright then
		return line:put(cut(text, math.max(2, limit - line.at)), ink)
	end
	local _, ticks = string.gsub(text, "`", "")
	return line:words(cut(text, math.max(2, limit - line.at + ticks)), ink, bright)
end

-- `wide` is how far the row may go when the evening gives way to the blocked rows. Answers too how many cells it takes to say
-- them and what comes next, or nil when it does not say them.
local function step(line, m, lead: string, limit: number, wide: number): (any, number?)
	local needs, aside = nil, false
	if m.total or m.waiting or m.next or (m.note and m.skills) then line:put("└ ", "dim") end
	if m.total then
		line:put("task ", "dim"):put(tostring(m.done), "ink", true):put("/" .. m.total, "dim"):gap()
		line:gauge(100 * m.done / m.total, 8, if m.look == "done" then { "green" } elseif LOOKS[m.look].warm then { "#ff6337", "#ffaf3c" } else { "#ff2d95", "#5fd7ff" })
		if m.blocked then
			local said = m.blocked .. " blocked"
			local after = if m.waiting then 3 + cells((string.gsub(m.waiting, "`", ""))) elseif m.next then (if m.phone then 5 else 10) + math.min(TITLE, cells(m.next)) else 0
			local all = line.at + 3 + cells(said) + after
			if all <= math.max(limit, wide) then
				line:put(" · ", "dim"):put(said, "ink")
				needs, aside = all, all > limit
				limit = if aside then wide else limit
			end
		end
	end
	local more = if m.total then " · " else ""
	if m.waiting then
		words(line:put(more, "dim"), m.waiting, limit, "ink", lead)
	elseif m.next then
		words(line:put(more .. (if m.phone then "" else "next "), "dim"):put("▸ ", lead), m.next, limit, "ink")
	elseif m.note and m.skills then
		words(line:put(more, "dim"), m.note, limit, "dim", lead)
	end
	if needs then line.least = if aside then line.at else needs end
	return line, needs
end

local function helpers(rows: { any }, m)
	-- The states stand under each other, behind the rails, or behind the counts when any helper has one.
	local states = 30
	for _, one in m.helpers do
		if one.total then states = 36 end
	end
	for k, one in m.helpers do
		local sign = HELPER[one.state] or HELPER.running
		local line = row(2):put(if k == #m.helpers then "└─ " else "├─ ", "dim"):put(sign[1] .. " ", sign[2]):put(cut(one.name, 17), "ink"):to(25)
		if one.total then
			line:gauge(100 * one.done / one.total, 4, { "green" }):gap():put(string.format("%d/%d", one.done, one.total), "ink"):gap()
		elseif not m.phone then
			line:put("━━━━", if one.state == "back" then "green" else "rail")
			if one.state == "running" then line.pieces[#line.pieces].rail = { at = line.at - 4, wide = 4 } end
			line:gap()
		end
		line:to(if m.phone and states == 30 then 25 else states):put(one.state, sign[2])
		if one.time then line:put(" · " .. one.time, "dim") end
		if k == #m.helpers and m.more > 0 then line:put(string.format(" +%d more", m.more), "dim") end
		table.insert(rows, line)
	end
end

-- Where the sun and the tool stand in a card as wide as it may get, counted in cells from the left. As on the terminal the sun
-- begins at three fifths; a tool at the right end and the stages may move it. A narrower card has it as far from the right end.
type Spot = { across: number, sun: number, tool: number }
local function spot(m, stages: { any }): Spot
	local box: measure.Measure = m.box or measure.PHONE
	local across = if box.most > 2000 then 120 else (box.most + TAIL - HEAD) // CELL
	local sun = 2 + math.round((across - 4) * 0.6)
	if m.tool then sun = math.min(sun, across - 2 - evening.SUN - TOOL) end
	if #m.helpers == 0 then sun = math.max(sun, stages[1].at - 1) end -- its first row is two cells narrower
	sun = math.min(sun, across - 3 - evening.SUN)
	return { across = across, sun = sun, tool = if m.tool then math.clamp(across - 2 - evening.SUN - sun, 12, MOST) else 0 }
end

-- The rows between the two edges, where things stand in them, and the cells the task's row needs for its blocked rows.
local function body(m, lead: string): ({ any }, Spot, number?)
	local rows = path(m, 2, if m.phone then PHONE else nil)
	local at = spot(m, rows)
	if #m.helpers == 0 and not m.phone and rows[1].at - 1 > at.across - 2 - evening.SUN - (if m.tool then TOOL else 1) then
		rows = path(m, 1)
		at = spot(m, rows)
	end
	local free = if m.phone then PHONE + 2 else at.sun - 1
	local wide = if m.phone then free else at.across - at.tool - 4
	local needs = nil
	if m.total or m.waiting or m.next or m.tool or (m.note and m.skills) then
		local line
		line, needs = step(row(2), m, lead, if #m.helpers < 2 then free else wide, wide)
		table.insert(rows, line)
	end
	helpers(rows, m)
	local last = skills(row(2), m, free)
	if m.whose then
		if m.phone and last.at > 2 and last.at + 3 + cells(m.whose) > PHONE then
			table.insert(rows, last)
			last = row(2)
		end
		if last.at > 2 then last:put(" · ", "dim") end
		words(last, m.whose, free, "dim")
	end
	if #rows == 1 then
		table.insert(rows, row()) -- the evening is three rows high
	end
	table.insert(rows, last)
	return rows, at, needs
end

-- What stands in the lower edge, in its order. Where it is too narrow for all, whole parts go, the first of GOES first.
local FOOT = {
	restart = function(line, m) line:put("restart to " .. m.restart, "amber", true) end,
	percent = function(line, m)
		local heat = level(m.percent, "lilac")
		line:put("ctx ", "dim"):put(string.format("%d%%", m.percent), heat, true):gap():gauge(m.percent, 5, if heat == "lilac" then { "#b48cff", "#d787ff" } else { heat })
		if m.size then line:gap():put(m.size, "dim") end
	end,
	git = function(line, m) line:put("⑂ ", "dim"):put(cut(m.git, 28), "cyan") end,
	model = function(line, m) line:put(cut(m.model, 28), "ink") end,
	others = function(line, m) line:put(m.others, "dim") end,
	release = function(line, m) line:put("v" .. m.release, "dim") end,
}
for kind, name in { five = "5h ", week = "1w " } do
	FOOT[kind] = function(line, m)
		local used = m[kind]
		local ink = level(used, "green")
		line:put(({ "◔ ", "◑ ", "◕ ", "● " })[math.clamp(math.ceil(used / 25), 1, 4)], ink):put(name, "dim"):put(string.format("%d%%", used), ink)
	end
end
local ORDER = { "restart", "percent", "five", "week", "git", "model", "others", "release" }
local GOES = { "release", "others", "model", "week", "five", "git", "percent", "restart" }
local function feet(m, across: number): { any }
	local out, gone, left = {}, {}, 0
	for _, kind in ORDER do
		if m[kind] then left += 1 end
	end
	for k = 0, #GOES do
		if k > 0 then
			if not m[GOES[k]] then continue end
			gone[GOES[k]] = true
			left -= 1
		end
		if left == 0 and out[1] then break end
		local line = row(3)
		for _, kind in ORDER do
			if m[kind] and not gone[kind] then
				if line.at > 3 then line:put(" · ", "dim") end
				FOOT[kind](line, m)
			end
		end
		if line.at + 3 <= (if m.phone then PHONE + 5 else across) or left <= 1 then
			table.insert(out, if line.at > 3 then line:gap() else row(2))
			if m.phone or line.at <= 36 then break end
		end
	end
	return out
end

--- The line below the input, in the order of the terminal's, and under it the last request. An unknown number is `--%`
-- and has no gauge, which would look like none used. Where one row is too narrow for all, the line goes on
-- in a second one after the context; `short` ones are as many as it takes.
local function status(m, tight: boolean, short: boolean?): { any }
	local line = row():pill("🔥LIT" .. (if m.release then " v" .. m.release else ""), LOOKS[m.look].pill)
	local rows, turn = { line }, 0
	-- On a phone, as in short rows, a part that finds no place in its row begins the next one.
	local function part(wide: number)
		turn += 1
		if tight and (m.phone or short) and line.at + 3 + wide > PHONE + 5 then
			line = row()
			table.insert(rows, line)
		end
		if #line.pieces == 0 then return line end
		return line:put(" │ ", if turn == 1 then "lilac" else BARS[(turn - 2) % #BARS + 1])
	end
	local function meter(name: string, used: number?, calm: string, long: number, size: string?, rest: string?)
		local heat = LEVELS[if used then level(used, calm) else "calm"]
		part(#name + 5 + long + (if size then #size + 1 else 0) + (if rest then #rest + 3 else 0)):put(name .. " ", "lilac")
		if used then line:gauge(used, long, heat[2], true) end
		line:put(if used then string.format("%d%%", used) else "--%", heat[1])
		if size then line:put("/" .. size, "lilac") end
		if rest then line:put(" ↻ " .. rest, "lilac") end
	end
	if m.model then part(cells(cut(m.model, 28))):put(cut(m.model, 28), "lilac") end
	meter("ctx", m.percent, "calm", 5, m.size)
	if tight and not m.phone and not short then
		line = row()
		table.insert(rows, line)
	end
	meter("5h", m.five, "green", 4, nil, m.five_rest)
	meter("1w", m.week, "green", 4, nil, m.week_rest)
	if m.git then part(4 + cells(cut(m.git, 28))):put("git " .. cut(m.git, 28), "lilac") end
	if m.last then table.insert(rows, row():put("└─ " .. cut(m.last, if m.phone then PHONE else 85), "last")) end
	return rows
end

--- The evening of a card: its name, and "-still" behind it when nothing moves.
local function sky(m: { [string]: any }): string
	local look = LOOKS[m.look]
	return (if m.club and look.sun == "cool" then "club" else look.sun) .. (if look.moves and m.motion ~= "off" then "" else "-still")
end

--- An evening as a property of the page, by day or by night, in the user's font. It is the same in every chat, so Tern has it once.
local function night(name: string, theme: string, font: string?): string
	local colours, still = string.gsub(name, "%-still$", "")
	local evenings = EVENINGS[colours][theme]
	local wide, high, film = evening.film(evenings.sun, evenings.sea, INK[theme].rail, GAP[theme], still > 0)
	return string.format("html { --litgravity-%s-%s: %s; }", theme, name, grid.picture(wide, high, film, font))
end

local BOX = 'content: ""; display: block; box-sizing: border-box; background-repeat: no-repeat;'
local SOLID = "linear-gradient(#000, #000)"
-- Where a row ends short of its place it was cut with `…` before; only a card narrower than it may get fades its words out.
local FADE = "linear-gradient(90deg, #000 calc(100% - var(--litgravity-fade, 24px)), transparent)"
local LOW = 460 -- px; a lower chat has one row above its input and one below
local SIDE = 16 -- px that stay free between a wide status line and each end of its pane

-- A length in the part of the chat that Tern zooms. A phone's card keeps its size there.
local function zoomed(size: number): string
	return string.format("%.1fpx", size)
end
local function fixed(size: number): string
	return string.format("calc(%.1fpx / var(--sf-zoom, 1))", size)
end

--- The sheet of one chat and its pictures. `where` is the selector of the chat's pane, `name` that of its motion; the badges
--- in `fresh` open. And how many cells the tool has.
local function sheet(where: string, m: { [string]: any }, name: string, fresh: { [string]: boolean }): (string, { string }, number)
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
	local loud = m.look ~= "idle"
	local top = row(3):pill("🔥 LIT", look.pill, nil, "brand"):put(" · ", "dim"):put(cut(m.title, 34), look.lead, loud)
	if m.club then top:gap():put("★ club", "gold", true) end
	top:gap()
	for k, lane in m.lanes do
		local own = LANE[(k - 1) % #LANE + 1]
		top:put("━━", if lane == "fail" then "red" elseif lane == "todo" then "rail" else own):gap()
	end
	local rows, at, needs = body(m, look.lead)
	table.insert(rows, 1, top)
	-- The rows for a pane too narrow for the blocked ones, and that width. A phone's is known, so `step` has decided there.
	local slim, thin = nil, ""
	if needs and not m.phone then
		local bare = table.clone(m)
		bare.blocked = nil
		slim = body(bare, look.lead)
		table.insert(slim, 1, top)
		-- With the cells in which words fade out, and those of the tool or the frame behind them.
		thin = pane(math.min((needs + 3 + (if m.tool then at.tool + 3 else 1.5)) * CELL + HEAD - TAIL, box.most, at.across * CELL) + box.margin)
	end
	local foot = #rows * ROW
	local high = foot + ROW
	local lower, below, close, closer = feet(m, at.across), status(m, m.phone == true), status(m, true), status(m, true, true)
	local low = #below * ROW

	-- The one row of a low chat: what waits, or how far it is.
	local short = row():pill("🔥 LIT", look.pill):put(" · ", "dim"):put(cut(m.title, 34), look.lead, loud)
	if m.waiting then
		short:put(" · ", "dim"):words(m.waiting, "ink", look.lead)
	elseif m.total then
		short:put(string.format(" %d/%d", m.done, m.total), "ink")
	end
	local state = m.state .. (if m.look == "idle" then " ○" elseif m.look == "done" then " ✓" elseif m.look == "rewind" then "" else " ●")
	local ends = (cells(state) + 4) * CELL - TAIL
	local function span(list: { any }): number
		local most = 0
		for _, one in list do
			most = math.max(most, one.at)
		end
		return most * CELL + 40
	end
	local left, under, brief = span(rows), math.max(span(below), span(close), span(closer)), span({ short })
	-- The chat width under which the line takes two rows. One row may be wider than the input: it grows to both sides, and in
	-- Console the input's middle is up to 6 px right of the pane's. A phone's never does, and its last 24 px fade out.
	local whole = below[1].at * CELL
	local two = if not m.phone then whole + 2 * SIDE + (if box.rest then 12 else 0) elseif whole + 24 > box.most then 99999 else whole + 4 + box.margin
	-- Under this one two rows are too narrow too, so it takes what it needs, as it always does on a phone.
	local few = if m.phone then 0 else math.min(two, math.max(close[1].at, close[2].at) * CELL + 4 + box.margin)

	-- The facts and the last request fade out at the right end, each only where it is wider than the line.
	local function ends_of(list: { any }): string
		local facts, most = if m.last then #list - 1 else #list, 0
		for k = 1, facts do
			most = math.max(most, list[k].at)
		end
		local function fade(wide: number): string
			return string.format("linear-gradient(90deg, #000 calc(100%% - clamp(0px, %s - 100%%, 24px)), transparent)", px(wide * CELL))
		end
		return string.format("mask-image: %s, %s; mask-size: 100%% %s, 100%% %s; mask-position: 0 0, 0 %s; mask-repeat: no-repeat;", fade(most), fade(list[#list].at), px(facts * ROW + 0.5), px(ROW), px(facts * ROW))
	end

	local card, right = where .. " .sf-dock::before", where .. " .tv-dock::before"
	local line, clock = where .. " .sf-dock::after", where .. " .tv-dock::after"
	-- Each picture is a property of the chat, by theme, and used by its name, since some rules below use the same ones.
	local pictures, named, by = {}, { dark = {}, light = {} }, "dark"
	local known: { [string]: string } = {}
	local function own(width: number, height: number, shapes: { string }, shift: number?): string
		local url = grid.picture(width, height, shapes, m.font, shift)
		if not known[by .. url] then
			table.insert(pictures, url)
			table.insert(named[by], string.format("--litgravity-p%d: %s;", #pictures, url))
			known[by .. url] = string.format("var(--litgravity-p%d)", #pictures)
		end
		return known[by .. url]
	end

	-- What moves: the badges, the lights on the rails, and the comet of the edges.
	local badges: { glow.Badge }, lights: { glow.Light }, opens = {}, {}, false
	local movers, long, places = {}, {}, {}
	local pitch = math.ceil((high + 1) / 13) * 13 -- a whole number of px at every font size
	if moves then
		for k, one in rows do
			local y = (k - 1) * ROW
			for _, piece in one.pieces do
				if piece.rail then
					table.insert(lights, { x = piece.rail.at * CELL + HEAD, y = y + 7.5, cells = piece.rail.wide, late = k * 0.17 })
				elseif piece.live then
					local new = fresh[piece.text] == true
					opens = opens or new
					table.insert(badges, {
						x = (piece.at - 1) * CELL + HEAD, y = y, cells = piece.pill, sweep = piece.live ~= "brand", fresh = new, fill = piece.stops,
						breath = if piece.live == "skill" then 0 else 0.22,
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
			local width, height, shapes = glow.film(badge, pitch)
			mover(own(width, height, shapes), px(width) .. " " .. px(height), px(badge.x) .. " " .. px(badge.y))
		end
		for _ in lights do
			mover("linear-gradient(#ffffffd9, #ffffffd9)", px(CELL) .. " " .. px(2), glow.AWAY)
		end
		for _, comet in glow.COMETS do
			mover(comet, px(glow.COMET) .. " " .. px(1), glow.AWAY)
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
		-- The state ends so many cells before the picture does.
		local function word(from: number): string
			return table.concat(grid.draw({ row(HALF - from - cells(state)):put(state, look.lead, loud) }, palette))
		end
		-- The left side of the frame (`turn` 1) or the right one (-1): two cells of each edge with a round corner. Straight lines are
		-- set on whole px as the edges between them are.
		local function frame(ink: string, turn: number): string
			local thin, round = 1 / CELL, 4 / CELL
			local x, up, down = 4.25 / CELL, 8.5 / CELL, (foot + 8.5) / CELL
			local straight = 2 - x - round
			if turn == -1 then x = HALF - 1 + x end
			local from = if turn == 1 then x + round else HALF - 2
			local side = if turn == 1 then straight else x - round - from
			-- At the right end the lower edge itself runs to the corner.
			local below = if turn == 1 then string.format("M%.5g %.5gh%.5gv%.4gh-%.5gz", from, down - thin / 2, side, thin, side) else ""
			return string.format('<path shape-rendering="crispEdges" fill="%s" d="M%.5g %.5gh%.5gv%.4gh-%.5gz%sM%.5g %.5gh%.4gV%.5gh-%.4gz"/>', ink,
				from, up - thin / 2, side, thin, side, below, x - thin / 2, up + round, thin, down - round, thin)
				.. string.format('<path fill="none" stroke="%s" stroke-width="%.4g" d="M%.5g %.5gA%.4g %.4g 0 0 %d %.5g %.5gM%.5g %.5gA%.4g %.4g 0 0 %d %.5g %.5g"/>', ink, thin,
					x + turn * round, up, round, round, if turn == 1 then 0 else 1, x, up + round, x, down - round, round, round, if turn == 1 then 0 else 1, x + turn * round, down)
		end
		local function said(from: { any }): string
			local shapes = grid.draw(from, palette, moves)
			table.insert(shapes, frame(edge[1], 1))
			return own(left, high, shapes, HEAD)
		end
		local side = own(HALF * CELL, high, { frame(edge[3], -1), word(3) }, TAIL)
		local bar = string.format("linear-gradient(90deg, %s, %s 45%%, %s)", edge[1], edge[2], edge[3])
		local out = { string.format("%s .sf-dock { --litgravity-words: %s; }", where, said(rows)) }
		if slim then
			table.insert(out, string.format("@container litgravity (width < %s) { %s .sf-dock { --litgravity-words: %s; } }", thin, where, said(slim)))
		end
		for k, one in lower do
			local rule = string.format("%s { background-image: %s; } %s .sf-dock { --litgravity-base: %s; }", card, layers({ side, "var(--litgravity-words)", own(one.at * CELL + HEAD, ROW, grid.draw({ one }, palette), HEAD) }, movers, { bar, bar }), where, px(one.at * CELL + HEAD))
			-- The one before needs its width, the corner and a piece of the edge.
			table.insert(out, if k == 1 then rule else string.format("@container litgravity (width < %s) { %s }", pane((lower[k - 1].at + 3) * CELL + box.margin), rule))
		end
		table.insert(out, string.format("%s { background-image: var(--litgravity-%s-%s); } %s { background-image: %s; }", right, theme, sky(m), line, own(under, low, grid.draw(below, palette))))
		table.insert(out, string.format("@container litgravity (width < %s) and (height >= %s) { %s { background-image: %s; } }", pane(two), lowest, line, own(under, #close * ROW, grid.draw(close, palette))))
		if few > 0 then
			table.insert(out, string.format("@container litgravity (width < %s) and (height >= %s) { %s { background-image: %s; } }", pane(few), lowest, line, own(under, #closer * ROW, grid.draw(closer, palette))))
		end
		local shown, says = own(brief, ROW, grid.draw({ short }, palette)), own(HALF * CELL, ROW, { word(0) })
		table.insert(out, string.format("@container litgravity (height < %s) { %s }", lowest,
			if m.phone then string.format("%s { background-image: %s, %s; }", card, shown, says) else string.format("%s { background-image: %s; } %s { background-image: %s; }", card, shown, right, says)))
		-- The LIT picture stands in the room above the card, where its left end is.
		if m.empty or m.began then
			local across, tall, shapes = mark.draw(theme, palette.ink, m.release, if m.empty then nil else m.began)
			-- `100%` of a picture's place leaves the picture out, so its width goes on top.
			local left = string.gsub(if box.rest then string.format("calc(100%% - %s - %s)", box.part, box.rest) else string.format("calc((100%% - %s) / 2)", box.part), "100%%", { ["100%"] = string.format("(100%% + %s)", px(across)) })
			table.insert(out, string.format("@container litgravity (height >= %s) { %s .tv-dock { --litgravity-rise: %dpx; } %s .sf-dock { padding-top: %s !important; background: %s %s calc(-1 * %s) / %s %s no-repeat content-box border-box; } }",
				pane(mark.LEAST), where, math.ceil(tall) + mark.GAP, where, rise, own(across, tall, shapes), left, rise, px(across), px(tall)))
		end
		return table.concat(out, "\n")
	end

	-- How many cells the sun ends before the card does. A card too narrow for the words of its rows and that place has the sun
	-- nearer to the end, step by step; a tool beside it keeps its place, and then there is no evening, as in a narrow terminal.
	local beyond = at.across - evening.SUN - at.sun
	local toolrow = if m.tool then 3 else 0 -- the row under the stages
	local least = 0
	for k = 0, 2 do
		local one = rows[#rows - k]
		least = math.max(least, (one.least or one.at) - k + 1 + evening.SUN)
	end
	local nearest = if toolrow > #rows - 3 or m.phone then beyond else math.min(beyond, 2)
	local full = math.min(box.most, at.across * CELL)
	local function narrower(place: number, rule: string): string
		local need = (least + place + 3) * CELL + HEAD - TAIL -- with the cells in which words fade out
		return string.format("@container litgravity (width < %s) { %s }", if least + place > at.across then "99999px" else pane(math.min(need, full) + box.margin), rule)
	end
	local nearer, place = {}, beyond
	while place > nearest do
		local rest = math.max(nearest, place - 3)
		table.insert(nearer, narrower(place, string.format("%s .tv-dock { --litgravity-beyond: %.1fpx; }", where, rest * CELL)))
		place = rest
	end
	-- Where the words of a row end: before the evening, the tool that runs, or the frame. The edges and
	-- the right side of the frame are never cut; that strip is as wide as its line. Each strip reaches a little into the next.
	local masks, sizes, spots = { SOLID, SOLID, SOLID }, { "100% " .. px(ROW + 0.5), "100% " .. px(ROW), px(1) .. " 100%" }, { "0 0", "0 " .. px(foot), "100% 0" }
	for k = 2, #rows do
		local below = #rows - k
		local free = if below < 3 then string.format("var(--litgravity-aside, 0px) - %.1fpx", below * CELL) else "0px"
		free = string.format("max(%.1fpx, %s)", (if k == toolrow then at.tool + 3 else 1.5) * CELL - TAIL, free)
		table.insert(masks, FADE)
		table.insert(sizes, string.format(if m.box then "calc(100%% - %s) %s" else "calc(100%% - %s / var(--sf-zoom, 1)) %s", free, px(ROW + 0.5)))
		table.insert(spots, "0 " .. px((k - 1) * ROW))
	end

	-- The evening shows where no words are: each of its rows begins behind those of the card's row and ends before the frame.
	local dusk, heights, tops = {}, {}, {}
	for k = 1, 3 do
		local n = #rows - 3 + k
		local from = string.format("min(%.1fpx, 100%% - var(--litgravity-beyond) - %.1fpx)", (rows[n].at + 2) * CELL, (evening.SUN + 2) * CELL)
		local to = (if n == toolrow then at.tool + 3 else 2) * CELL - TAIL
		dusk[k] = string.format("linear-gradient(90deg, transparent calc(%s), #000 calc(%s + 8px), #000 calc(100%% - %.1fpx), transparent calc(100%% - %.1fpx))", from, from, to, to)
		heights[k] = string.format("100%% %.1fpx", ROW + 0.1)
		tops[k] = string.format("0 %.1fpx", (k - 1) * ROW)
	end

	-- In a low chat the state stands in the second box, so the words can fade before it. On a phone that box begins higher
	-- than the card, so there the card has both, and the words are cut.
	local lone = if m.phone
		then string.format("%s { height: %s; background-size: %s %s, %s %s; background-position: 0 0, 100%% 0; background-origin: border-box; background-clip: content-box, border-box; padding-right: %s; mask-image: none; }", card, px(ROW), px(brief), px(ROW), px(HALF * CELL), px(ROW), px(ends))
		else string.format("%s { height: %s; background-size: %s %s; background-position: 0 0; mask-image: linear-gradient(90deg, #000 calc(100%% - %s), transparent calc(100%% - %s)); mask-size: 100%% 100%%; mask-position: 0 0; animation: none; } %s { display: block; top: 0; width: %.1fpx; height: %.1fpx; background-size: auto; mask-image: none; animation: none; }",
			card, px(ROW), px(brief), px(ROW), px(ends + 20), px(ends), right, HALF * CELL, ROW)

	local from = top.at * CELL + HEAD
	-- The state with the right side of the frame, the words and the lower edge's facts; what moves; the free piece of each edge.
	local before, after = { "100% 0", "0 0", "0 " .. px(foot) }, { px(from) .. " " .. px(8), "var(--litgravity-base) " .. px(foot + 8) }
	return table.concat({
		-- Tern leaves 24 px above the input's part. The card stands there, so both its halves start at the same height.
		string.format("%s .tn-body { container: litgravity / size; } %s .tv-dock { --litgravity-beyond: %.1fpx; --litgravity-aside: calc(var(--litgravity-beyond) + %.1fpx); --litgravity-fade: 0px; --litgravity-sky: calc(100%% + %.1fpx - var(--litgravity-beyond)); } %s .sf-dock { padding-top: %s; }", where, where, beyond * CELL, (evening.SUN + 1) * CELL - TAIL, evening.RIGHT * CELL + TAIL, where, rise),
		string.format("@container litgravity (width < %s) { %s .tv-dock { --litgravity-fade: 24px; } }", pane(full + box.margin), where),
		string.format("%s { %s width: %s; height: %s; margin: 0 %s %s auto;", card, BOX, box.part, px(high), box.rest or "auto", px(14)),
		string.format("background-size: %s;", layers({ px(HALF * CELL) .. " " .. px(high), px(left) .. " " .. px(high), "var(--litgravity-base) " .. px(ROW) }, long, { string.format("calc(100%% - %s) %s", px(from + ends), px(1)), string.format("calc(100%% - var(--litgravity-base) - %s) %s", px(CELL - 0.25 - TAIL), px(1)) })),
		string.format("background-position: %s; %s", layers(before, places, after), if moves then glow.play(name, opens, pace) else ""),
		string.format("mask-image: %s; mask-size: %s; mask-position: %s; mask-repeat: no-repeat; }", table.concat(masks, ", "), table.concat(sizes, ", "), table.concat(spots, ", ")),
		if moves then glow.keyframes(name, before, badges, lights, after, pitch, { from = from, ends = ends, top = 8, foot = foot + 8 }, px) else "",
		string.format("%s { %s %s top: calc(%.1fpx + var(--litgravity-rise, 0px)); width: %s; height: %.1fpx; background-size: %.1fpx; background-position: var(--litgravity-sky) 0; mask-image: %s; mask-size: %s; mask-position: %s; mask-repeat: no-repeat; %s }", right, BOX, corner_at, foot - evening.HIGH, box.chat, evening.HIGH, evening.WIDE, table.concat(dusk, ", "), table.concat(heights, ", "), table.concat(tops, ", "), if moves then evening.play(pace) else ""),
		string.format("@media (prefers-reduced-motion: reduce) { %s, %s { animation: none; } }", card, right),
		-- Tern moves what stands behind a tray in the input's part to its end, so the line goes there too.
		string.format("%s { %s order: 2; width: %s; height: %s; margin: %s %s 0 auto; background-size: %s %s; %s }", line, BOX, box.part, px(low), px(6), box.rest or "auto", px(under), px(low), if m.phone then "mask-image: linear-gradient(90deg, #000 calc(100% - 24px), transparent);" else ends_of(below)),
		if m.phone then "" else string.format("@container litgravity (width >= %s) { %s { width: max(%s, %s); %s} }", pane(two), line, box.part, px(whole), if box.rest then string.format("margin-right: calc(%s - max(0px, (%s - %s) / 2)); ", box.rest, px(whole), box.part) else ""),
		string.format("@container litgravity (width < %s) and (height >= %s) { %s { height: %s; background-size: %s %s; %s } }", pane(two), lowest, line, px(#close * ROW), px(under), px(#close * ROW), if m.phone then "" else ends_of(close)),
		string.format("@container litgravity (width < %s) and (height >= %s) { %s { height: %s; background-size: %s %s; %s } }", pane(few), lowest, line, px(#closer * ROW), px(under), px(#closer * ROW), if m.phone then "" else ends_of(closer)),
		-- Little width: no evening. Little height: one row for the card and one for the status line.
		table.concat(nearer, "\n"),
		narrower(nearest, string.format("%s .tv-dock { --litgravity-aside: 0px; } %s { display: none; }", where, right)),
		string.format("@container litgravity (height < %s) { %s %s { height: %s; } %s { display: none; } }", lowest, lone, line, px(ROW), clock),
		images("dark"),
		string.format("@media (prefers-color-scheme: light) { %s }", images("light")),
		string.format("%s .tv-dock { %s }", where, table.concat(named.dark, " ")),
		string.format("@media (prefers-color-scheme: light) { %s .tv-dock { %s } }", where, table.concat(named.light, " ")),
	}, "\n"), pictures, at.tool
end

--- The tool with its clock at the right end of the task's row, over the sky, in `room` cells: a turning sign for what runs now,
--- `›` for the last one that came back.
local function clock(where: string, model: any, tool: { name: string, at: number, running: boolean }, now: number, room: number): string
	local all = math.max(0, now - tool.at)
	local h, m, s = all // 3600, all // 60 % 60, all % 60
	local time = if h > 0 then string.format("%d:%02d:%02d", h, m, s) else string.format("%d:%02d", m, s)
	local name, between = string.gsub(tool.name, "%c", " "), " · "
	local free = room - 2 - #time
	if cells(name) > free - 3 then
		name, between = cut(name, free - 1), " "
	end
	local stop = 2 + cells(name)
	local function ink(theme: string): string
		local p = INK[theme]
		return string.format("background: linear-gradient(90deg, %s 0 %.1fpx, %s %.1fpx %.1fpx, %s %.1fpx); background-clip: text;", p.cyan, 1.5 * CELL, p.ink, 1.5 * CELL, stop * CELL, p.dim, stop * CELL)
	end
	local at, box = where .. " .tv-dock::after", (model.box or measure.PHONE) :: measure.Measure
	-- Each letter is a cell wide, whatever the font.
	return string.format('%s { content: "%s %s%s%s"; position: absolute; zoom: %.4f; z-index: 1; pointer-events: none; top: calc(%.1fpx + var(--litgravity-rise, 0px)); right: calc((100%% - %s) / 2 + %.1fpx); white-space: pre; font: 400 13px/%.1fpx var(--tv-font, var(--mono)); letter-spacing: calc(%.1fpx - 1ch); font-variant-ligatures: none; color: transparent; %s } @media (prefers-color-scheme: light) { %s { %s } }',
		at, if tool.running then SPIN[now % #SPIN + 1] else "›", string.gsub(name, '[\\"]', "\\%0"), between, time, box.zoom, 2 * ROW, box.chat, 2 * CELL - TAIL, ROW, CELL, ink("dark"), at, ink("light"))
end

return { sheet = sheet, clock = clock, sky = sky, night = night, keyframes = evening.keyframes }
