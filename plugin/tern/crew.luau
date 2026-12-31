-- Draws the list in Tern's sidebar: each agy chat and its helpers. roster.luau works out what stands there.
-- Tern runs this apart from the window half: `tern` is a global here, and no other file can be required.

local MARK = { ask = "?", failed = "!", done = "✓", work = "", rest = "" }
local SAYS = { ask = "waits for you", failed = "failed", done = "finished", work = "works", rest = "rests" }

local kit = tern.kit
local view = kit.view()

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
	span(row, "name", "name", one.name)
	if one.full then
		kit.el(row, "full", "span", { class = "full", text = one.full, title = "The context is " .. one.full .. " full" })
	end
	span(row, "count", "count", one.count)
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
	view.render(ui, "", nil, function(root)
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

return {
	mount = draw,
	update = draw,
	event = function(ui, ev)
		view.event(ui, ev)
	end,
}
