-- Draws the list in Tern's sidebar: each agy chat and its helpers. roster.luau works out what stands there.
-- Tern runs this apart from the window half: `tern` is a global here, and no other file can be required.

local MARK = { ask = "?", failed = "!", done = "✓", work = "", rest = "" }
local SAYS = { ask = "waits for you", failed = "failed", done = "finished", work = "works", rest = "rests" }
local AGAIN_MS = 60 * 1000 -- a list that cannot be drawn is tried once more after this long
local FORGET_MS = 10 * 60 * 1000 -- a failure so long ago no longer counts

local kit = tern.kit
local view, place, places = nil, nil, 0 -- the view, the element it draws in, and how many of those there were

local function span(parent, key: string, class: string, text: string?)
	if text then
		kit.el(parent, key, "span", { class = class, text = text })
	end
end

local function helper(parent, one)
	local box = kit.el(parent, "h" .. one.id, "div", { class = if one.works then "helper works" else "helper back", title = one.name .. (if one.task then " · " .. one.task else "") })
	span(box, "dot", "dot", if one.works then "" else "✓")
	span(box, "what", "what", one.task or one.name)
	span(box, "time", "time", one.time)
	if one.works then
		-- agy names a helper's tool once it came back.
		local parts = {}
		if one.task then table.insert(parts, one.name) end
		if one.tool then table.insert(parts, "last " .. one.tool) end
		span(box, "who", "who", if #parts > 0 then table.concat(parts, " · ") else nil)
	end
end

local function chat(parent, one)
	local box = kit.el(parent, "c" .. one.pane, "div", { class = "chat " .. one.mood .. (if one.here then " here" else "") })
	local row = kit.el(box, "go", "button", { class = "row", title = one.name .. " · " .. SAYS[one.mood] .. (if one.time then " · " .. one.time else ""), on = { click = function(ui)
		ui.send("list", "go", tostring(one.pane))
	end } })
	span(row, "mark", "mark", MARK[one.mood])
	span(row, "name", if one.blocked then "name whole" else "name", one.name)
	if one.full then
		kit.el(row, "full", "span", { class = "full", text = one.full, title = "The context is " .. one.full .. " full" })
	end
	span(row, "count", "count", one.count)
	if one.blocked then
		span(kit.el(row, "stuck", "span", { class = "stuck" }), "words", "words", "· " .. one.blocked)
	end
	span(row, "time", "time", one.time)
	if one.says or one.usual then
		local line = kit.el(box, "line", "div", { class = "line" })
		kit.el(line, "says", "span", { class = "says", text = one.says or "", title = one.says })
		span(line, "usual", "usual", one.usual)
	end
	if #one.helpers > 0 then
		local crew = kit.el(box, "crew", "div", { class = "crew" })
		for _, each in one.helpers do
			helper(crew, each)
		end
		if one.more > 0 then
			kit.el(crew, "more", "div", { class = "more", text = string.format("+%d more", one.more) })
		end
	end
end

local function draw(ui, model)
	view.render(ui, place, nil, function(root)
		local head = kit.el(root, "head", "button", { class = "head", ["aria-expanded"] = if model.folded then "false" else "true", on = { click = function(ui)
			ui.send("head", "fold", "")
		end } })
		span(head, "lit", "lit", "LIT")
		span(head, "of", "of", "agy")
		kit.el(head, "sum", "span", { class = if model.asks then "sum ask" else "sum", text = model.sum, title = model.tip })
		kit.el(head, "fold", "span", { class = if model.folded then "fold" else "fold open", icon = "chev-r" })
		if not model.folded then
			local list = kit.el(root, "list", "div", { class = "list" })
			for _, one in model.chats do
				chat(list, one)
			end
		end
	end)
end

local newest = nil -- the facts of the last look, also of one that came while nothing is drawn
local waits, broke = false, false

--- Draws the list, or takes it away for a minute when that fails. When it fails again soon after, Tern gets the error and shows
--- it with a button to reload. A view that broke off draws nothing any more, so the next try has a new one in a new element.
local function show(ui, model)
	newest = model
	if waits then
		return
	end
	if not place then
		places += 1
		view, place = kit.view(), "place" .. places
		ui.el(place, "", "div")
	end
	local good, why = pcall(draw, ui, model)
	if good then
		return
	elseif broke then
		error(why, 0)
	end
	waits, broke = true, true
	ui.remove(place)
	place = nil
	ui.after(AGAIN_MS, function(later)
		waits = false
		show(later, newest)
	end)
	ui.after(FORGET_MS, function()
		broke = false
	end)
end

return {
	mount = show,
	update = show,
	event = function(ui, ev)
		view.event(ui, ev)
	end,
}
