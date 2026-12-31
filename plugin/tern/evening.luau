-- The evening of the LIT card, in cells as on the terminal's card (plugin/hud/sunset.mjs has the same sun, waves and stars):
-- half a sun cut in eighths of a row, stars and a shooting star, and the sea as `~`, `-` and `.`, moving while agy works. It is a
-- film: one picture holds every frame, each below the last, and Tern moves it along by itself. No code of ours runs while it plays.

local grid = require("./grid")

local SUN = 18 -- cells
local LEFT, RIGHT = 56, 36 -- cells of sky and sea beside it
local WIDE = LEFT + SUN + RIGHT
local FRAMES, SECONDS = 24, 4.8 -- a step of the terminal's card is 200 ms too
local PITCH = 65 -- px between two frames: a multiple of 13 is a whole number of px at every font size
local TURN = 2 * math.pi
local EIGHTH = grid.TALL / 8
local SLITS = { 0, 1, 2 } -- eighths of a dark gap over each band of the sun

-- Each star by its row and its cells from the sun's left edge.
local STARS = { { 0, -43 }, { 1, -38 }, { 0, -33 }, { 1, -30 }, { 0, -27 }, { 1, -21 }, { 0, -16 }, { 1, -11 }, { 0, -7 }, { 1, -4 }, { 0, 21 }, { 1, 24 }, { 0, 28 }, { 1, 31 }, { 0, 34 }, { 0, 41 }, { 1, 45 } }

-- How many eighths of each row and cell the sun fills, from the top row down.
local DOME: { { number } } = {}
for r = 1, 3 do
	DOME[r] = {}
	for x = 1, SUN do
		local side = (x - 0.5 - SUN / 2) / (SUN / 2)
		DOME[r][x] = math.clamp(math.round(math.sqrt(1 - side * side) * 24) - (3 - r) * 8, 0, 8)
	end
end

--- Adds frame `k`. Every wave comes round a whole number of times in a film, so it has no seam.
local function frame(out: { string }, k: number, sun: { string }, sea: { string }, faint: string, gap: string?, still: boolean)
	local t = k / FRAMES
	local texts: { [string]: { string } }, places: { [string]: { string } } = {}, {}
	local function letter(sign: string, col: number, r: number, ink: string, bold: boolean?)
		local key = string.format('y="%.5g" fill="%s"%s', r * grid.TALL + grid.BASE, ink, if bold then ' font-weight="700"' else "")
		if not texts[key] then texts[key], places[key] = {}, {} end
		table.insert(texts[key], sign)
		table.insert(places[key], tostring(col))
	end
	for col = 0, WIDE - 1 do
		local off = col - LEFT - SUN / 2 + 0.5
		local far = math.abs(off)
		if far > SUN / 2 then
			local wave = math.sin(far * 0.62 - 2 * TURN * t) + 0.8 * math.sin(off * 0.31 + TURN * t) + 0.6 * math.sin(off * 1.37 - TURN * t)
			local level = wave * 0.62 + 1.05 - far / 34
			if level >= 0.22 then
				-- In few steps, so neighbours share a colour and a piece of text.
				local ink = grid.mix(faint, grid.along(sea, far // 4 / 13), math.round(math.min(1, 0.2 + level * 0.55) * 8) / 8)
				letter(if level > 1 then "~" elseif level > 0.55 then "-" else ".", col, 2, ink, level > 1.5)
			end
		end
	end
	for _, star in STARS do
		local glow = 0.5 + 0.5 * math.sin(TURN * t + star[2] * 2.1)
		letter(if glow > 0.85 then "*" elseif glow > 0.45 then "+" else ".", LEFT + star[2], star[1], grid.mix(faint, if star[2] % 2 == 1 then sea[2] else sea[4], 0.35 + math.round(glow * 8) / 8 * 0.65))
	end
	-- One shooting star a round, behind the sun: its head, two dashes and a point.
	if not still and k >= 2 and k < 12 then
		local col = LEFT + SUN + 19 - 4 * (k - 2)
		for n, sign in { "*", "-", "-", "." } do
			letter(sign, col + n - 1 + n // 4, 0, ({ "#e6ebff", "#b3c0f8", "#9db0f6", "#7aa2f7" })[n], n == 1)
		end
	end
	local shapes = { string.format('<g transform="translate(0 %.6g)">', k * PITCH / grid.CELL) }
	for key, all in texts do
		table.insert(shapes, string.format('<text x="%s" %s>%s</text>', table.concat(places[key], " "), key, table.concat(all)))
	end
	table.insert(shapes, '<g shape-rendering="crispEdges">')
	for r = 1, 3 do
		if gap and r > 1 then
			table.insert(shapes, string.format('<path fill="%s" d="M%d %.5gh%dv%.4gh-%dz"/>', gap, LEFT + 4 - r, (r - 1) * grid.TALL, SUN - 8 + 2 * r, EIGHTH * SLITS[r], SUN - 8 + 2 * r))
		end
		-- Light runs up the sun and ripples across it.
		local before, path = "", ""
		for x = 1, SUN + 1 do
			local heat = if still then 0.25 else 0.5 + 0.5 * math.sin(2 * TURN * t + (r - 1) * 1.5 + 0.55 * math.sin(x * 0.8 + TURN * t))
			local ink = if x > SUN then "" else grid.mix(sun[r], "#ffffff", 0.38 * math.round(heat * 6) / 6)
			if ink ~= before then
				if path ~= "" then table.insert(shapes, string.format('<path fill="%s" d="%s"/>', before, path)) end
				before, path = ink, ""
			end
			local full = if x > SUN then 0 else DOME[r][x]
			if full > 0 then
				local high = math.min(full, 8 - SLITS[r]) * EIGHTH
				path ..= string.format("M%d %.5gh1v%.4gh-1z", LEFT + x - 1, r * grid.TALL - high, high)
			end
		end
	end
	table.insert(out, table.concat(shapes) .. "</g></g>")
end

--- The film in these colours, or its first frame when nothing moves: its width, its height and its shapes. `gap` is the
--- colour between the bands of the sun, or nil when what is behind shows there.
local function film(sun: { string }, sea: { string }, faint: string, gap: string?, still: boolean): (number, number, { string })
	local count = if still then 1 else FRAMES
	local out = {}
	for k = 0, count - 1 do
		frame(out, k, sun, sea, faint, gap, still)
	end
	return WIDE * grid.CELL, PITCH * count, out
end

--- The declaration that plays it, each round `pace` times as long.
local function play(pace: number): string
	return string.format("animation: litgravity-evening %.1fs steps(%d) infinite;", SECONDS * pace, FRAMES)
end

return {
	SUN = SUN,
	RIGHT = RIGHT,
	WIDE = WIDE * grid.CELL,
	HIGH = 3 * grid.ROW,
	film = film,
	play = play,
	-- Where it stands from left to right is the card's to say.
	keyframes = string.format("@keyframes litgravity-evening { from { background-position: var(--litgravity-sky) 0; } to { background-position: var(--litgravity-sky) -%dpx; } }", FRAMES * PITCH),
}
