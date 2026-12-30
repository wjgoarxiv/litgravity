-- What moves on the card itself while agy works, as on the terminal's: the LIT mark and the badge of the stage at work
-- breathe, a light sweeps over that badge and over the skill in use, a new badge opens with a flash, a comet runs along the
-- upper edge and back along the lower one, and a light walks the rail to the stage at work and those of running helpers.
-- A badge is a film as the evening is: its frames stand a card's height apart, so only one of them is ever in the card.

local BEATS, OPENING = 24, 12 -- frames of a round, and of a badge that opens
local STEPS, SECONDS = 96, 4.8 -- two rounds, since the comet needs one for each edge
local COMET = 84 -- px, twelve cells

export type Badge = { x: number, y: number, wide: number, fill: { string }, breath: number, sweep: boolean, fresh: boolean }
export type Light = { x: number, y: number, cells: number, late: number }

--- The film of one badge in a card `high` px high, on the gradient `fill` (its `id` is "badge"): its width, its height and
--- its shapes.
local function film(badge: Badge, fill: string, high: number): (number, number, { string })
	local wide = badge.wide
	local out = { "<defs>", fill, '<linearGradient id="beam"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".62"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>' }
	local function pill(y: number, long: number, white: number)
		table.insert(out, string.format('<rect y="%d" width="%.1f" height="18" rx="9" fill="url(#badge)"/>', y, long))
		if white > 0.01 then
			table.insert(out, string.format('<rect y="%d" width="%.1f" height="18" rx="9" fill="#fff" fill-opacity="%.2f"/>', y, long, white))
		end
	end
	local beam = math.max(16, wide * 0.36)
	for k = 0, BEATS - 1 do
		local y = k * high
		pill(y, wide, badge.breath * (0.5 - 0.5 * math.cos(2 * math.pi * k / BEATS)))
		local x = (wide + beam) * 1.3 * k / BEATS - beam
		if badge.sweep and x < wide then
			table.insert(out, string.format('<clipPath id="c%d"><rect y="%d" width="%.1f" height="18" rx="9"/></clipPath><rect clip-path="url(#c%d)" x="%.1f" y="%d" width="%.1f" height="18" fill="url(#beam)"/>', k, y, wide, k, x, y, beam))
		end
	end
	if not badge.fresh then
		return wide, BEATS * high, out
	end
	-- It opens past its size, comes back, and cools down from white.
	for k = 1, OPENING do
		local t = k / OPENING - 1
		pill((BEATS + k - 1) * high, math.max(18, wide * math.min(1, 1 + 2.7 * t ^ 3 + 1.7 * t ^ 2)), -0.8 * t)
	end
	return wide, (BEATS + OPENING) * high, out
end

-- One for each edge, head first, with a tail that cools down.
local COMETS = {
	"linear-gradient(90deg, transparent, #ff6337 45%, #ff2d95 82%, #fff 95%)",
	"linear-gradient(270deg, transparent, #ff6337 45%, #ff2d95 82%, #fff 95%)",
}
local AWAY = "-200px 0"

--- The keyframes that move all of it. A style has one list of positions, so every layer is in every step: `before` and
--- `after` are those of the layers that stand still. `edge` says where the comet may run, `px` writes a length.
local function keyframes(name: string, before: { string }, badges: { Badge }, lights: { Light }, after: { string }, high: number, edge: { from: number, ends: number, foot: number }, px: (number) -> string): string
	local function step(k: number, opening: number?): string
		local list = table.clone(before)
		for _, badge in badges do
			local beat = if opening and badge.fresh then BEATS + opening else k // 2 % BEATS
			table.insert(list, px(badge.x) .. " " .. px(badge.y - beat * high))
		end
		for _, light in lights do
			table.insert(list, px(light.x + (k / STEPS * 3.4 + light.late) % 1 * light.cells // 1 * 7.2) .. " " .. px(light.y))
		end
		-- From behind the title to before the state, and back from the corner to the facts.
		local way = 2 * k / STEPS
		table.insert(list, if way < 1 then string.format("calc(%s + (100%% - %s) * %.3f) %s", px(edge.from), px(edge.from + edge.ends), way, px(8.8)) else AWAY)
		table.insert(list, if way < 1 then AWAY else string.format("calc(var(--litgravity-base) + max(0px, 100%% - var(--litgravity-base) - %s) * %.3f) %s", px(14), 2 - way, px(edge.foot + 8.8)))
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
