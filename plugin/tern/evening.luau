-- The evening of the LIT card: half a sun that glows, stars, a shooting star and the sea, moving while agy works as on the
-- terminal's card (plugin/hud/sunset.mjs has the same waves). It is a film: one picture without letters holds every frame,
-- each below the last, and Tern moves it along by itself. No code of ours runs while it plays.

local WIDE, HIGH = 290, 58 -- px of a frame
local FRAMES, SECONDS = 40, 4.8
local CELL = 7.2
local MID = WIDE - 97 -- the middle of the sun
local TURN = 2 * math.pi

-- The sun's stripes: from and to, as distances from its middle, and the upper and lower line.
local function dome(y: number): string
	return string.format("M%d %dA62 52 0 0 1 %d %dZ", MID - 46, y + 20, MID + 46, y + 20)
end
local function band(from: number, to: number, high: number, low: number): string
	return string.format("M%d %dH%dA62 52 0 0 1 %d %dH%dA62 52 0 0 1 %d %dZ", MID - from, high, MID + from, MID + to, low, MID - to, MID - from, high)
end
-- Each by its middle and its size.
local STARS = { { -73, 9, 4 }, { 74, 7, 4 }, { 64, 26, 2 }, { -63, 22, 1 }, { 81, 32, 1 } }

local function rgb(hex: string): (number, number, number)
	local all = tonumber(string.sub(hex, 2), 16) :: number
	return all // 65536, all // 256 % 256, all % 256
end
-- In eight steps, so neighbours of one colour share a path.
local function mix(a: string, b: string, k: number): string
	local n = math.clamp(math.round(k * 8), 0, 8) / 8
	local r, g, c = rgb(a)
	local x, y, z = rgb(b)
	return string.format("#%02x%02x%02x", r + (x - r) * n, g + (y - g) * n, c + (z - c) * n)
end

--- Adds frame `k`. Every wave comes round a whole number of times in a film, so it has no seam.
local function frame(out: { string }, k: number, sun: { string }, sea: { string }, faint: string, still: boolean)
	local t, top = k / FRAMES, k * HIGH
	local lit: { [string]: { string } } = {}
	for cell = -math.floor(MID / CELL), math.floor((WIDE - 12 - MID) / CELL) do
		local far = math.abs(cell)
		local wave = math.sin(far * 0.62 - 2 * TURN * t) + 0.8 * math.sin(cell * 0.31 + TURN * t) + 0.6 * math.sin(cell * 1.37 - TURN * t)
		local level = wave * 0.62 + 1.05 - far / 34
		if level >= 0.22 and far * CELL > 64 then
			local at = math.min(3.99, far / 13)
			local ink = mix(faint, mix(sea[at // 1 + 1], sea[at // 1 + 2], at % 1), math.min(1, 0.35 + level * 0.6))
			lit[ink] = lit[ink] or {}
			table.insert(lit[ink], string.format("M%.1f %d%s", MID + cell * CELL, top + 48, if level > 1 then "q1.7 -3 3.2 0t3.2 0" elseif level > 0.55 then "h4.6" else "h.8"))
		end
	end
	for ink, waves in lit do
		table.insert(out, string.format('<path stroke="%s" stroke-width="1.4" d="%s"/>', ink, table.concat(waves)))
	end
	for n, star in STARS do
		local light = 0.5 + 0.5 * math.sin(TURN * t + star[1] * 2.1)
		local x, y, size = MID + star[1], top + star[2], star[3] * (0.55 + 0.45 * light)
		table.insert(out, string.format('<path stroke="%s" stroke-width="1.2" d="M%d %.1fv%.1fM%.1f %dh%.1f"/>', mix(faint, if n % 2 == 1 then sea[2] else sea[4], 0.35 + 0.65 * light), x, y - size, 2 * size, x - size, y, 2 * size))
	end
	-- One shooting star a round, behind the sun.
	local dash = t * SECONDS / 1.1
	if k > 0 and dash < 1 then
		local x = WIDE - 14 - dash * (WIDE - 60)
		table.insert(out, string.format('<path stroke="#a9b6e8" stroke-width="1.3" stroke-opacity=".5" d="M%.1f %dh18"/><circle cx="%.1f" cy="%d" r="1.5" fill="#dfe6ff"/>', x, top + 5, x, top + 5))
	end
	for row, shape in { dome(top), band(49, 58, top + 23, top + 38), band(60, 62, top + 41, top + 55) } do
		local glow = 0.5 + 0.5 * math.sin(2 * TURN * t + (row - 1) * 1.5) -- light runs up the sun
		table.insert(out, string.format('<path stroke="none" fill="%s" d="%s"/>', mix(sun[row], "#ffffff", if still then 0 else 0.4 * glow), shape))
	end
end

--- The film in these colours, or its first frame when nothing moves: its width, its height and its shapes.
local function film(sun: { string }, sea: { string }, faint: string, still: boolean): (number, number, { string })
	local count = if still then 1 else FRAMES
	local out = { '<g fill="none" stroke-linecap="round">' }
	for k = 0, count - 1 do
		frame(out, k, sun, sea, faint, still)
	end
	table.insert(out, "</g>")
	return WIDE, HIGH * count, out
end

--- The declaration that plays it; `slow` at a third of the pace.
local function play(slow: boolean): string
	return string.format("animation: litgravity-evening %.1fs steps(%d) infinite;", if slow then 3 * SECONDS else SECONDS, FRAMES)
end

return {
	WIDE = WIDE,
	HIGH = HIGH,
	film = film,
	play = play,
	keyframes = string.format("@keyframes litgravity-evening { from { background-position: 0 0; } to { background-position: 0 -%dpx; } }", FRAMES * HIGH),
}
