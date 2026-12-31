--!strict
-- How large a card is. Tern draws a chat for letters of 13 px and zooms its input with the user's font. The card stands in the
-- zoomed part, so it grows by itself and only has to know how wide the input is in the chosen look. The evening, the
-- tool's clock and every "narrower than" are outside of that part and need the zoom as a number.

export type Measure = {
	zoom: number,
	most: number, -- px, the widest card, without the zoom like `margin`
	margin: number, -- px of a pane beside its card
	chat: string, -- how wide the card is, as seen from the chat
	part: string, -- and from the zoomed part
	rest: string?, -- in there, what stays free on the right; without it the card is centred
}

-- A phone tells no font, so a card there keeps this size.
local PHONE: Measure = { zoom = 1, most = 720, margin = 44, chat = "min(720px, 100% - 24px)", part = "min(calc(720px / var(--sf-zoom, 1)), 100% - 24px)" }
local FREE = 20 -- px that Tern leaves beside a chat
local STEPS = { Standard = 1, Wide = 2, Full = 3 }

local function measure(look: any, width: any, font: any): Measure
	local zoom, step = (tonumber(font) or 13) / 13, STEPS[width] or 1
	if look == "Console" then
		-- The input gives up three letters of the terminal on the left (--cn-gut) and takes 12 px of them back.
		local column = "min(1040px, 100%)"
		return { zoom = zoom, most = 1028, margin = FREE + 12, chat = column, part = "calc(" .. column .. " - (var(--cn-gut, 12px) - 12px))", rest = "max(0px, (100% - 1040px) / 2)" }
	elseif look == "Spine" then
		local most = ({ 824, 1144, 9999 })[step]
		local chat = string.format("min(%dpx, 100%% - 2 * max(16px, min(40px, 4%%)) - 16px)", most)
		return { zoom = zoom, most = most, margin = FREE + 96, chat = chat, part = "calc(100% - 2 * var(--sp-side) - 16px)" }
	elseif step == 3 then
		local wide = "min(max(720px, 100% - 160px), 100% - 32px)"
		return { zoom = zoom, most = 9999, margin = FREE + 160, chat = wide, part = wide }
	end
	local most = ({ 720, 840 })[step]
	local wide = string.format("min(%dpx, 100%% - 32px)", most)
	return { zoom = zoom, most = most, margin = FREE + 32, chat = wide, part = wide }
end

--- By Tern's settings, each of which an older Tern may not have; and the font of its terminal, or nil for its own.
local function set(settings: any): (Measure, string?)
	local function value(key: string): any
		local good, found = pcall(settings.get, settings, key)
		return if good then found else nil
	end
	local font = value("font_family")
	return measure(value("surface_chat"), value("chat_width"), value("ui_font_size") or value("font_size")), if type(font) == "string" and font ~= "" then font else nil
end

return { PHONE = PHONE, set = set }
