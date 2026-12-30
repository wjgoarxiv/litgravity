-- The evening of the LIT card: half a sun that glows, stars, a shooting star and the sea, moving while agy works as on the
-- terminal's card (plugin/hud/sunset.mjs has the same waves and stars). It is a film: one picture without letters holds every
-- frame, each below the last, and Tern moves it along by itself. No code of ours runs while it plays.

local WIDE, HIGH = 480, 58 -- px of a frame
local SIDE = 214 -- px the sun takes with the sea and the stars on its right
local FRAMES, SECONDS = 40, 4.8
local CELL = 7.2
local MID = WIDE - 122 -- the middle of the sun
local TURN = 2 * math.pi

-- The upper stripe of the sun, and a stripe between two lines, by their distances from its middle.
local function dome(y: number): string
	return string.format("M%d %dA62 52 0 0 1 %d %dZ", MID - 46, y + 20, MID + 46, y + 20)
end
local function band(from: number, to: number, high: number, low: number): string
	return string.format("M%d %dH%dA62 52 0 0 1 %d %dH%dA62 52 0 0 1 %d %dZ", MID - from, high, MID + from, MID + to, low, MID - to, MID - from, high)
end
-- Each by its row and its cells from the sun's left edge.
local STARS = { { 0, -43 }, { 1, -38 }, { 0, -33 }, { 1, -30 }, { 0, -27 }, { 1, -21 }, { 0, -16 }, { 1, -11 }, { 0, -7 }, { 1, -4 }, { 0, 20.5 }, { 1, 23 } }

local function rgb(hex: string): (number, number, number)
	local all = tonumber(string.sub(hex, 2), 16) :: number
	return all // 65536, all // 256 % 256, all % 256
end
-- In eight steps, so neighbours of one colour share a path, and each mixture is worked out once.
local mixed: { [string]: string } = {}
local function mix(a: string, b: string, k: number): string
	local n = math.clamp(math.round(k * 8), 0, 8)
	local key = a .. b .. n
	local out = mixed[key]
	if not out then
		local r, g, c = rgb(a)
		local x, y, z = rgb(b)
		out = string.format("#%02x%02x%02x", r + (x - r) * n / 8, g + (y - g) * n / 8, c + (z - c) * n / 8)
		mixed[key] = out
	end
	return out
end

local function asterisk(x: number, y: number): string
	return string.format("M%.1f %.1fv7M%.1f %.1fl6 3.4M%.1f %.1fl6 -3.4", x, y - 3.5, x - 3, y - 1.7, x - 3, y + 1.7)
end

--- Adds frame `k`. Every wave comes round a whole number of times in a film, so it has no seam.
local function frame(out: { string }, k: number, sun: { string }, sea: { string }, faint: string, still: boolean)
	local t, top = k / FRAMES, k * HIGH
	local lines: { [string]: { string } } = {}
	local function line(ink: string, thick: number, path: string)
		local key = string.format('stroke="%s" stroke-width="%.1f"', ink, thick)
		lines[key] = lines[key] or {}
		table.insert(lines[key], path)
	end
	for cell = -math.floor((MID - 4) / CELL), math.floor((WIDE - 14 - MID) / CELL) do
		local far = math.abs(cell)
		if far * CELL <= 65 then
			continue -- the sun stands here
		end
		local wave = math.sin(far * 0.62 - 2 * TURN * t) + 0.8 * math.sin(cell * 0.31 + TURN * t) + 0.6 * math.sin(cell * 1.37 - TURN * t)
		local level = wave * 0.62 + 1.05 - far / 34
		if level >= 0.22 then
			local at = math.min(3.99, far / 13)
			local ink = mix(faint, mix(sea[at // 1 + 1], sea[at // 1 + 2], at % 1), math.min(1, 0.24 + level * 0.6))
			local x, y = MID + cell * CELL - 3, top + 48
			-- As the terminal's `~`, `-` and `.`.
			if level > 1 then
				line(ink, if level > 1.5 then 1.9 else 1.4, string.format("M%.1f %dq1.7 -3.6 3.2 0t3.2 0", x, y))
			elseif level > 0.55 then
				line(ink, 1.4, string.format("M%.1f %dh4.4", x + 0.8, y))
			else
				line(ink, 1.6, string.format("M%.1f %dh.1", x + 3, y + 2))
			end
		end
	end
	for _, star in STARS do
		local light = 0.5 + 0.5 * math.sin(TURN * t + star[2] * 2.1)
		local x, y = MID - 62 + star[2] * CELL, top + 8 + star[1] * 19
		local ink = mix(faint, if star[2] % 2 == 1 then sea[2] else sea[4], 0.35 + 0.65 * light)
		if light > 0.85 then
			line(ink, 1.2, asterisk(x, y))
		elseif light > 0.45 then
			line(ink, 1.2, string.format("M%.1f %.1fv6M%.1f %.1fh6", x, y - 3, x - 3, y))
		else
			line(ink, 1.6, string.format("M%.1f %.1fh.1", x, y))
		end
	end
	-- One shooting star a round, behind the sun: its head, two dashes and a point.
	local dash = (t * SECONDS - 0.4) / 1.1
	if not still and dash >= 0 and dash < 1 then
		local x, y = WIDE - 16 - dash * 300, top + 8
		line("#7aa2f7", 1.6, string.format("M%.1f %dh.1", x + 25, y))
		line("#9db0f6", 1.3, string.format("M%.1f %dh5", x + 14, y))
		line("#b3c0f8", 1.5, string.format("M%.1f %dh6", x + 6, y))
		line("#e6ebff", 1.5, asterisk(x, y))
	end
	for stroke, paths in lines do
		table.insert(out, string.format('<path %s d="%s"/>', stroke, table.concat(paths)))
	end
	for n, shape in { dome(top), band(49, 58, top + 23, top + 38), band(60, 62, top + 41, top + 55) } do
		-- Light runs up the sun and ripples across it.
		local stops = {}
		for at = 0, 6 do
			local glow = if still then 0 else 0.5 + 0.5 * math.sin(2 * TURN * t + (n - 1) * 1.5 + 0.55 * math.sin(at * 2.4 + TURN * t))
			stops[at + 1] = string.format('<stop offset="%.2f" stop-color="%s"/>', at / 6, mix(sun[n], "#ffffff", 0.45 * glow))
		end
		table.insert(out, string.format('<linearGradient id="s%d-%d">%s</linearGradient><path stroke="none" fill="url(#s%d-%d)" d="%s"/>', k, n, table.concat(stops), k, n, shape))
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

--- The declaration that plays it, each round `pace` times as long.
local function play(pace: number): string
	return string.format("animation: litgravity-evening %.1fs steps(%d) infinite;", SECONDS * pace, FRAMES)
end

return {
	WIDE = WIDE,
	HIGH = HIGH,
	SIDE = SIDE,
	film = film,
	play = play,
	keyframes = string.format("@keyframes litgravity-evening { from { background-position: 100%% 0; } to { background-position: 100%% -%dpx; } }", FRAMES * HIGH),
}
