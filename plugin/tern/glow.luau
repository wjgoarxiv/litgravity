-- What moves on the card itself while agy works, as on the terminal's: the LIT mark and the badge of the stage at work
-- breathe, a light sweeps over that badge and over the skill in use, a new badge opens with a flash, a comet runs along the
-- upper edge and back along the lower one, and a light walks the rail to the stage at work and those of running helpers.
-- A badge is a film as the evening is: its frames stand further apart than a card is high, so only one of them is ever in it.

local grid = require("./grid")

local BEATS, OPENING = 24, 12 -- frames of a round, and of a badge that opens
local STEPS, SECONDS = 96, 4.8 -- two rounds, since the comet needs one for each edge
local COMET = 12 * grid.CELL

export type Badge = { x: number, y: number, cells: number, fill: { string }, breath: number, sweep: boolean, fresh: boolean }
export type Light = { x: number, y: number, cells: number, late: number }

--- The film of one badge, its frames `pitch` px apart: its width, its height and its shapes.
local function film(badge: Badge, pitch: number): (number, number, { string })
	local n = badge.cells
	local colours = grid.spread(badge.fill, n)
	local out = {}
	local function add(y: number, some: { string }, long: number, opacity: string?)
		local cells = {}
		grid.pill(out, cells, 0, y, some, long, opacity)
		table.insert(out, grid.crisp(cells))
	end
	table.insert(out, '<defs><g id="b">')
	add(0, colours, n)
	table.insert(out, "</g></defs>")
	local function white(y: number, long: number, bright: number)
		local all = {}
		for k = 1, long do
			all[k] = "#fff"
		end
		if bright > 0.01 then
			add(y, all, long, string.format("%.2f", bright))
		end
	end
	for k = 0, BEATS - 1 do
		local y = k * pitch / grid.CELL
		table.insert(out, string.format('<use href="#b" y="%.6g"/>', y))
		white(y, n, badge.breath * (0.5 - 0.5 * math.cos(2 * math.pi * k / BEATS)))
		if badge.sweep then
			-- The light is brightest in its middle and covers a third of the badge.
			local beam = 1.4 * k / BEATS - 0.2
			for at = 1, n do
				local bright = 0.6 * (1 - math.abs((at - 1) / math.max(1, n - 1) - beam) / 0.18)
				if bright > 0.04 then
					local one = {}
					one[at] = "#fff"
					add(y, one, n, string.format("%.2f", bright))
				end
			end
		end
	end
	if badge.fresh then
		-- It grows cell by cell and cools down from white.
		for k = 1, OPENING do
			local y, t = (BEATS + k - 1) * pitch / grid.CELL, k / OPENING - 1
			local long = math.clamp(math.round(n * (1 + 2.7 * t ^ 3 + 1.7 * t ^ 2)), 2, n)
			add(y, table.move(colours, 1, long, 1, {}), long)
			white(y, long, -0.8 * t)
		end
	end
	return n * grid.CELL, (BEATS + (if badge.fresh then OPENING else 0)) * pitch, out
end

-- One for each edge, head first, with a tail that cools down.
local COMETS = {
	"linear-gradient(90deg, transparent, #ff6337 45%, #ff2d95 82%, #fff 95%)",
	"linear-gradient(270deg, transparent, #ff6337 45%, #ff2d95 82%, #fff 95%)",
}
local AWAY = "-200px 0"

--- The keyframes that move all of it. A style has one list of positions, so every layer is in every step: `before` and
--- `after` are those of the layers that stand still. `edge` says where the comet may run, `px` writes a length.
local function keyframes(name: string, before: { string }, badges: { Badge }, lights: { Light }, after: { string }, pitch: number, edge: { from: number, ends: number, top: number, foot: number }, px: (number) -> string): string
	local function step(k: number, opening: number?): string
		local list = table.clone(before)
		for _, badge in badges do
			local beat = if opening and badge.fresh then BEATS + opening else k // 2 % BEATS
			table.insert(list, px(badge.x) .. " " .. px(badge.y - beat * pitch))
		end
		for _, light in lights do
			table.insert(list, px(light.x + (k / STEPS * 3.4 + light.late) % 1 * light.cells // 1 * grid.CELL) .. " " .. px(light.y))
		end
		-- From behind the title to before the state, and back from the corner to the facts.
		local way = 2 * k / STEPS
		table.insert(list, if way < 1 then string.format("calc(%s + (100%% - %s) * %.3f) %s", px(edge.from), px(edge.from + edge.ends), way, px(edge.top)) else AWAY)
		table.insert(list, if way < 1 then AWAY else string.format("calc(var(--litgravity-base) + max(0px, 100%% - var(--litgravity-base) - %s) * %.3f) %s", px(14), 2 - way, px(edge.foot)))
		table.move(after, 1, #after, #list + 1, list)
		return table.concat(list, ", ")
	end
	local round = {}
	for k = 0, STEPS - 1 do
		round[k + 1] = string.format("%.2f%% { background-position: %s; }", k / STEPS * 100, step(k))
	end
	local first = string.format("100%% { background-position: %s; } }", step(0))
	local css = string.format("@keyframes %s { %s %s", name, table.concat(round, " "), first)
	for _, badge in badges do
		if badge.fresh then
			local open = {}
			for k = 0, OPENING - 1 do
				open[k + 1] = string.format("%.1f%% { background-position: %s; }", k / OPENING * 100, step(0, k))
			end
			return string.format("%s\n@keyframes %s-open { %s %s", css, name, table.concat(open, " "), first)
		end
	end
	return css
end

--- The declaration that plays it, each round `pace` times as long. A new badge opens first; the round begins when it is open.
local function play(name: string, opens: boolean, pace: number): string
	local round = string.format("%s %.1fs step-end", name, SECONDS * pace)
	return if opens then string.format("animation: %s-open 0.72s step-end 0.1s 1 backwards, %s 0.82s infinite;", name, round) else string.format("animation: %s infinite;", round)
end

return { COMET = COMET, COMETS = COMETS, AWAY = AWAY, film = film, keyframes = keyframes, play = play }
