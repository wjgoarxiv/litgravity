-- The LIT picture above the card: in a chat without a word yet, and for a moment after a `lit` prompt. It is the smallest
-- of lib/mark.mjs with a square for each pixel.

local SQUARE = 8 -- px
local SKY = 12 -- rows above the ground; after a `lit` prompt only these are drawn
local FACE = 7.8 -- px, a cell of the 13 px mono face

local ART = {
	"!!!!!!!%!!!!#!!!!!!!!!!!",
	"!%!!!!!!!!!!!!!!!!!!!!#!",
	"!!!!mm!!!mmmm!mmmmmm!!!!",
	"&&&&mc$&&&mc$$mccccc$&&&",
	"&&&&me$&&Ame$AA$me$$$&&&",
	"))#)mg$)--mg$---mg$)))))",
	"))))mh$)))mh$)))mh$)))%)",
	"))))mjmm11mj$111mj$)))))",
	"0000mlll$mllm333ml$00000",
	"00000$$$$0$$$$000$$00000",
	"555555555555555555555555",
	"6<66<6<6<66<6<66<6<6<66<",
	"6;6;;6;6;;6;6;6;;6;6;;6;",
	"6@@6@@6@@6@@6@@6@@6@@6@@",
}
-- The signs of a colour, then the colour. The letters go from a pale sky to deep blue; `m` is their white edge.
local PAINT = {
	{ "!", "#111122" }, { "&", "#111133" }, { ")", "#221133" }, { "0", "#331144" }, { "$", "#111111" }, { "%", "#ffffff" }, { "#", "#88eeff" },
	{ "A", "#ffaa44" }, { "-", "#ff8833" }, { "1", "#ff5555" }, { "3", "#ff4477" }, { "5", "#ffbbee" }, { "6", "#ff3399" }, { "<", "#ff55aa" }, { ";", "#220033" }, { "@", "#ff77cc" },
	{ "m", "#ffffff" }, { "c", "#9bc9fd" }, { "e", "#3975ee" }, { "g", "#c4d4fa" }, { "h", "#f3f8ff" }, { "j", "#b0ccf3" }, { "l", "#1e3a8a" },
}
local TITLE = { dark = { "#8be9fd", "#ff2d95", "#ffd23f" }, light = { "#006f99", "#c0186b", "#9a5b00" } }
local FLASH = { dark = { "#ff6337", "#ff2d95", "#00e5ff" }, light = { "#bd3f0b", "#c0186b", "#006f99" } }

local function scene(rows: number): string
	local out = { string.format('<g transform="scale(%d)" shape-rendering="crispEdges">', SQUARE) }
	for _, one in PAINT do
		local runs = "[" .. (if one[1] == "%" or one[1] == "-" then "%" else "") .. one[1] .. "]+()"
		local path = {}
		for y = 1, rows do
			for from, to in string.gmatch(ART[y], "()" .. runs) do
				table.insert(path, string.format("M%d %dh%dv1h-%dz", from - 1, y - 1, to - from, to - from))
			end
		end
		if #path > 0 then
			table.insert(out, string.format('<path fill="%s" d="%s"/>', one[2], table.concat(path)))
		end
	end
	return table.concat(out) .. "</g>"
end

local function text(y: number, more: string, body: string): string
	return string.format('<text y="%d" font-size="13"%s>%s</text>', y, more, body)
end

--- Its width, its height and its shapes. Under it stand the name and the `release`, or the workflow that just `began`.
local function draw(theme: string, ink: string, release: string?, began: string?): (number, number, { string })
	local rows, wide = if began then SKY else #ART, #ART[1] * SQUARE
	local colours = (if began then FLASH else TITLE)[theme]
	local glow = string.format('<linearGradient id="glow"><stop stop-color="%s"/><stop offset=".5" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient>', colours[1], colours[2], colours[3])
	local y = rows * SQUARE + 15
	if began then
		return math.max(wide, (#began + 21) * FACE), y + 5, { scene(rows), glow, text(y, "", '🔥 <tspan font-weight="700" fill="url(#glow)">LIT IGNITED · ' .. began .. "</tspan> 🔥") }
	end
	local middle = string.format(' x="%d" text-anchor="middle" fill=', wide / 2)
	local out = { scene(rows), glow, text(y, middle .. '"url(#glow)"', "LIT · antigravity") }
	if release then
		y += 16
		table.insert(out, text(y, middle .. '"' .. ink .. '"', "litgravity v" .. release))
	end
	return wide, y + 5, out
end

return {
	draw = draw,
	SECONDS = 6, -- how long it stays after a `lit` prompt
	LEAST = 560, -- px of the chat; a lower one has no room for it
	GAP = 8, -- px to the card
}
