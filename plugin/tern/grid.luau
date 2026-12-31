-- Pictures drawn as a terminal draws them: every letter stands on its own cell, rows touch, pills and gauges fill whole cells.
-- So a card looks alike in every font, also in one whose letters are narrower than a cell. Lengths in a picture are in cells.

local CELL, ROW = 7.8, 16.5 -- px, a cell of a terminal with letters of 13 px
local TALL, BASE = ROW / CELL, 12.5 / CELL
local DEFAULT = "Ioskeley Mono Term, SF Mono, Menlo, Consolas, monospace" -- Tern's own first

-- What the terminal draws itself, so no font is asked for it: as a path that starts at a point of the cell. Lines first.
local THIN, THICK = 1 / CELL, 2 / CELL
local MIDDLE, STEM = 8 / CELL, 3.75 / CELL
local LINES = {
	["─"] = { 0, MIDDLE },
	["━"] = { 0, MIDDLE - THIN / 2 },
	["│"] = { STEM, 0, string.format("h%.4gv%.4gh-%.4gz", THIN, TALL, THIN) },
	["└"] = { STEM, 0, string.format("h%.4gv%.4gh%.4gv%.4gh-%.4gz", THIN, MIDDLE, 1 - STEM - THIN, THIN, 1 - STEM) },
	["├"] = { STEM, 0, string.format("h%.4gv%.4gh%.4gv%.4gh-%.4gv%.4gh-%.4gz", THIN, MIDDLE, 1 - STEM - THIN, THIN, 1 - STEM - THIN, TALL - MIDDLE - THIN, THIN) },
}
local RING = "a.45 .45 0 1 0 .9 0a.45 .45 0 1 0-.9 0zm.1 0a.35 .35 0 1 1 .7 0a.35 .35 0 1 1-.7 0z"
local SIGNS = {
	["●"] = { 0.05, 1.07, "a.45 .45 0 1 0 .9 0a.45 .45 0 1 0-.9 0z" },
	["○"] = { 0.05, 1.07, RING },
	["◔"] = { 0.05, 1.07, RING .. "m.35 0v-.4a.4 .4 0 0 1 .4 .4z" },
	["◑"] = { 0.05, 1.07, RING .. "m.35 -.4a.4 .4 0 0 1 0 .8z" },
	["◕"] = { 0.05, 1.07, RING .. "m.35 -.4a.4 .4 0 1 1-.4 .4h.4z" },
	["▸"] = { 0.24, 0.74, "l.52 .32l-.52 .32z" },
	-- A branch, for `git`.
	["⑂"] = { 0.2, 0.45, "h.13v.92q.36-.05 .36-.4v-.27h-.14l.2-.27l.2 .27h-.13v.3q0 .44-.49 .52v.2h-.13z" },
}

local EMOJI = {}
for _, code in utf8.codes("⌚⌛⏩⏪⏫⏬⏰⏳◽◾☔☕♈♉♊♋♌♍♎♏♐♑♒♓♿⚓⚡⚪⚫⚽⚾⛄⛅⛎⛔⛪⛲⛳⛵⛺⛽✅✊✋✨❌❎❓❔❕❗➕➖➗➰➿⬛⬜⭐⭕") do
	EMOJI[code] = true
end
--- How many cells a letter takes in a terminal: Hangul, Han and an emoji take two.
local function wide(code: number): number
	if code < 0x1100 then
		return 1
	end
	return if code <= 0x115F or code >= 0x2E80 and code <= 0xD7A3 or code >= 0xF900 and code <= 0xFAFF or code >= 0xFE30 and code <= 0xFE6F or code >= 0xFF00 and code <= 0xFF60 or code >= 0x1F000 or EMOJI[code] then 2 else 1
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
	return (string.gsub(string.sub(text, 1, at - 1), "%s+$", "")) .. "…"
end

local function rgb(hex: string): (number, number, number)
	local all = tonumber(string.sub(hex, 2), 16) :: number
	return all // 65536, all // 256 % 256, all % 256
end
-- In 32 steps, and each mixture is worked out once.
local mixed: { [string]: string } = {}
local function mix(a: string, b: string, k: number): string
	local n = math.clamp(math.round(k * 32), 0, 32)
	if n == 0 or a == b then
		return a
	end
	local key = a .. b .. n
	local out = mixed[key]
	if not out then
		local r, g, c = rgb(a)
		local x, y, z = rgb(b)
		out = string.format("#%02x%02x%02x", math.round(r + (x - r) * n / 32), math.round(g + (y - g) * n / 32), math.round(c + (z - c) * n / 32))
		mixed[key] = out
	end
	return out
end
--- A colour at `k` (0 to 1) along a list of them.
local function along(stops: { string }, k: number): string
	if #stops == 1 then
		return stops[1]
	end
	local at = math.clamp(k, 0, 1) * (#stops - 1)
	local from = math.min(#stops - 1, at // 1 + 1)
	return mix(stops[from], stops[from + 1], at - from + 1)
end
--- The colour of each of `n` cells. The two halves of a wide letter are one.
local function spread(stops: { string }, n: number): { string }
	local out = {}
	for k = 1, n do
		out[k] = along(stops, (k - 1) / math.max(1, n - 1))
	end
	return out
end

local function light(hex: string): number
	local function one(value: number): number
		local c = value / 255
		return if c <= 0.03928 then c / 12.92 else ((c + 0.055) / 1.055) ^ 2.4
	end
	local r, g, b = rgb(hex)
	return 0.2126 * one(r) + 0.7152 * one(g) + 0.0722 * one(b)
end
local inks: { [string]: string } = {}
--- Letters for a coloured cell, as toneInk in plugin/hud/card.mjs: its own hue, as deep as it takes to read them well.
local function tone(ground: string, letter: string): string
	local start = if letter == "." then 48 else 40
	local key = ground .. start
	if not inks[key] then
		local r, g, b = rgb(ground)
		local low, range = math.min(r, g, b), math.max(1, math.max(r, g, b) - math.min(r, g, b))
		local bright, ink = light(ground) + 0.05, "#000000"
		for deep = start, 1, -1 do
			local function part(value: number): number
				return math.round(2.55 * deep * (0.05 + 1.9 * (value - low) / range))
			end
			ink = string.format("#%02x%02x%02x", part(r), part(g), part(b))
			if bright / (light(ink) + 0.05) >= 4.5 then
				break
			end
		end
		inks[key] = ink
	end
	return inks[key]
end

-- One row of cells: its pieces, each with the cell it starts at.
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
--- `ink` is a name of the palette or a colour; `live` names what moves here while agy works.
function Row.put(self: any, text: string, ink: any, bold: boolean?, live: string?)
	local all = cells(text)
	table.insert(self.pieces, { text = text, ink = ink, at = self.at, wide = all, bold = bold, live = live })
	self.at += all
	return self
end
--- A pill with round ends of a cell each. `ink` nil: each letter takes its colour from its cell.
function Row.pill(self: any, text: string, stops: { any }, ink: string?, live: string?)
	table.insert(self.pieces, { text = text, ink = ink or "tone", at = self.at + 1, bold = true, stops = stops, pill = cells(text) + 2, live = live })
	self.at += cells(text) + 2
	return self
end
--- A gauge of so many cells with its ends. The cell the fill ends in is partly mixed, or with `fine` filled to the point.
function Row.gauge(self: any, percent: number, long: number, stops: { any }, fine: boolean?)
	table.insert(self.pieces, { at = self.at, gauge = long, share = math.clamp(percent, 0, 100) / 100, stops = stops, fine = fine })
	self.at += long
	return self
end
--- Words with `commands` between backticks: those are bright.
function Row.words(self: any, text: string, ink: string, bright: string)
	for plain, command in string.gmatch(text .. "``", "([^`]*)`([^`]*)`") do
		if plain ~= "" then self:put(plain, ink) end
		if command ~= "" then self:put(command, bright, bright ~= ink) end
	end
	return self
end

local ESCAPES = { ["&"] = "&amp;", ["<"] = "&lt;", [">"] = "&gt;", ['"'] = "&quot;" }
local function safe(text: string): string
	return (string.gsub(string.gsub(text, "%c", " "), '[&<>"]', ESCAPES))
end

--- The names in the user's font setting, a list or nil, without what could end a name early.
local function faces(font: string?): { string }
	local names = {}
	for name in string.gmatch(string.sub(font or "", 1, 300), "[^,]+") do
		name = string.match(string.gsub(name, "[%c'\"\\]", ""), "^%s*(.-)%s*$") :: string
		if name ~= "" and utf8.len(name) then
			table.insert(names, name)
		end
	end
	return names
end

--- The user's font as a picture names it. A picture sees no variable of the page.
local function family(font: string?): string
	local names = {}
	for _, name in faces(font) do
		table.insert(names, "&quot;" .. safe(name) .. "&quot;")
	end
	table.insert(names, DEFAULT)
	return table.concat(names, ", ")
end

local URL = { ["%"] = "%25", ["#"] = "%23", ['"'] = "'" } -- the quotes in letters and names are escaped before
--- A picture so many px large as the text of a sheet. `shift` moves all of it to the right.
local function picture(width: number, height: number, shapes: { string }, font: string?, shift: number?): string
	local svg = string.format('<svg xmlns="http://www.w3.org/2000/svg" width="%.1f" height="%.1f" font-family="%s"><g transform="translate(%.4g) scale(%.4g)" font-size="%.5g">%s</g></svg>',
		width, height, family(font), shift or 0, CELL, 13 / CELL, table.concat(shapes))
	return 'url("data:image/svg+xml,' .. string.gsub(svg, '[%%#"]', URL) .. '")'
end

-- Shapes whose straight sides are set on whole px. Two that only touch may still leave a px between them, so one reaches a
-- little (UNDER) below the next.
local UNDER = 0.1
local function crisp(shapes: { string }): string
	return if #shapes > 0 then '<g shape-rendering="crispEdges">' .. table.concat(shapes) .. "</g>" else ""
end

--- Adds a pill or a part of one: its two round `ends`, and its `cells` between them, which go into crisp(). `colours` are those of its
--- cells from the first on, of `n` in all, with the row's top at `y`.
local function pill(ends: { string }, cells: { string }, x: number, y: number, colours: { string }, n: number, opacity: string?)
	local more = if opacity then ' fill-opacity="' .. opacity .. '"' else ""
	local under = if opacity then 0 else UNDER
	if colours[1] then
		table.insert(ends, string.format('<path fill="%s"%s d="M%.5g %.5gh-%.4ga1 %.5g 0 0 0 0 %.5gh%.4gz"/>', colours[1], more, x + 1 + under, y, under, TALL / 2, TALL, under))
	end
	if colours[n] then
		table.insert(ends, string.format('<path fill="%s"%s d="M%.5g %.5gh%.4ga1 %.5g 0 0 1 0 %.5gh-%.4gz"/>', colours[n], more, x + n - 1 - under, y, under, TALL / 2, TALL, under))
	end
	local from = 2
	for k = 2, n - 1 do
		if colours[k] ~= colours[k + 1] or k == n - 1 then
			if colours[k] then
				local long = k - from + 1 + (if k < n - 1 and colours[k + 1] then under else 0)
				table.insert(cells, string.format('<path fill="%s"%s d="M%.5g %.5gh%.4gv%.5gh-%.4gz"/>', colours[k], more, x + from - 1, y, long, TALL, long))
			end
			from = k + 1
		end
	end
end

local function gauge(ends: { string }, cells: { string }, piece: any, stops: { string }, track: string, y: number)
	local n = piece.gauge
	local out = {}
	if piece.fine then
		local body = n - 2
		local full = piece.share * body
		for k = 1, n do
			out[k] = track
		end
		if full > 0 then
			out[1] = stops[1]
			for k = 1, full // 1 do
				out[k + 1] = along(stops, (k - 1) / math.max(1, body - 1))
			end
			if full >= body then out[n] = stops[#stops] end
		end
		pill(ends, cells, piece.at, y, out, n)
		local part = full % 1
		if part > 0 then
			local eighths = math.max(1, math.round(part * 8)) / 8
			table.insert(cells, string.format('<path fill="%s" d="M%.5g %.5gh%.3gv%.5gh-%.3gz"/>', along(stops, (full // 1) / math.max(1, body - 1)), piece.at + 1 + full // 1, y, eighths, TALL, eighths))
		end
		return
	end
	for k = 1, n do
		out[k] = mix(track, along(stops, (k - 1) / math.max(1, n - 1)), math.clamp(piece.share * n - k + 1, 0, 1))
	end
	pill(ends, cells, piece.at, y, out, n)
end

--- The shapes of some rows. A pill that moves is a film of its own under these letters, so with `moves` it stays out. A
--- colour is a name of the palette, `#rrggbb`, or two of them with how far it is from the first to the second.
local function draw(rows: { any }, palette: { [string]: string }, moves: boolean?): { string }
	local out, crisps, texts, lines, signs = {}, {}, {}, {}, {}
	local function real(ink: any): string
		return if type(ink) == "table" then mix(real(ink[1]), real(ink[2]), ink[3]) else palette[ink] or ink
	end
	local function all(stops: { any }): { string }
		local real_ones = {}
		for k, one in stops do
			real_ones[k] = real(one)
		end
		return real_ones
	end
	for k, one in rows do
		local y = (k - 1) * TALL
		local letters: { [string]: { string } }, places: { [string]: { string } } = {}, {}
		local joint = 0 -- the cell behind the last horizontal line
		for _, piece in one.pieces do
			if piece.gauge then
				gauge(out, crisps, piece, all(piece.stops), palette.track, y)
				continue
			end
			local grounds = if piece.stops then spread(all(piece.stops), piece.pill) else nil
			if grounds and not (moves and piece.live) then
				pill(out, crisps, piece.at - 1, y, grounds, piece.pill)
			end
			local at, own = piece.at, if piece.ink == "tone" then "" else real(piece.ink)
			for _, code in utf8.codes(piece.text) do
				local letter = utf8.char(code)
				local ink = if piece.ink == "tone" and grounds then tone(grounds[at - piece.at + 2], letter) else own
				local shape, kind = LINES[letter], lines
				if not shape then shape, kind = SIGNS[letter], signs end
				if letter == "─" or letter == "━" then
					local under, thick = if at == joint then UNDER else 0, if letter == "─" then THIN else THICK
					lines[ink] = (lines[ink] or "") .. string.format("M%.5g %.5gh%.4gv%.4gh-%.4gz", at - under, y + shape[2], 1 + under, thick, 1 + under)
					joint = at + 1
				elseif shape then
					kind[ink] = (kind[ink] or "") .. string.format("M%.5g %.5g%s", at + shape[1], y + shape[2], shape[3])
				elseif code > 32 then
					local key = string.format('fill="%s"%s', ink, if piece.bold then ' font-weight="700"' else "")
					if not letters[key] then letters[key], places[key] = {}, {} end
					table.insert(letters[key], safe(letter))
					table.insert(places[key], string.format("%.5g", at))
				end
				at += wide(code)
			end
		end
		for key, some in letters do
			table.insert(texts, string.format('<text y="%.5g" x="%s" %s>%s</text>', y + BASE, table.concat(places[key], " "), key, table.concat(some)))
		end
	end
	for ink, path in lines do
		table.insert(crisps, string.format('<path fill="%s" d="%s"/>', ink, path))
	end
	table.insert(out, crisp(crisps))
	table.move(texts, 1, #texts, #out + 1, out)
	for ink, path in signs do
		table.insert(out, string.format('<path fill="%s" d="%s"/>', ink, path))
	end
	return out
end

return {
	CELL = CELL, ROW = ROW, TALL = TALL, BASE = BASE,
	cells = cells, cut = cut, mix = mix, along = along, spread = spread, safe = safe, faces = faces,
	row = row, draw = draw, pill = pill, crisp = crisp, picture = picture,
}
