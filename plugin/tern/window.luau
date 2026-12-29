-- Once a second: the focused pane's file, drawn in the widget bar when it changed. With no file, a broken one or one
-- older than a day nothing is mounted, so the bar has no gap.
local tern = require("tern")
local panes = require("./panes")

local DAY_MS = 24 * 60 * 60 * 1000
local shown: string? = nil -- the file text on screen

local function text(value: any): string
	return if type(value) == "string" then value else ""
end

local function model(raw: string)
	local file = tern.json.decode(raw)
	if type(file) ~= "table" or file.version ~= 1 or type(file.at) ~= "number" or text(file.state) == "" then
		return nil
	end
	if math.abs(os.time() * 1000 - file.at) > DAY_MS then
		return nil
	end
	local counted = type(file.done) == "number" and type(file.total) == "number"
	return {
		state = file.state,
		waiting = text(file.waiting),
		title = text(file.title),
		count = if counted then string.format("%d/%d", file.done, file.total) else "",
		skill = text(file.skill),
	}
end

local function look(cx)
	local pane = cx.session:focused()
	local ok, raw = pcall(function()
		return tern.fs.read(panes.file(pane), 65536)
	end)
	local good, now = pcall(model, if ok then raw else "")
	if not good or now == nil then
		if shown then
			shown = nil
			tern.ui.unmount("bar")
			tern.chrome.refresh() -- Tern opens and closes the bar only when its chrome is drawn again
		end
	elseif raw ~= shown then
		if shown then
			tern.ui.update("bar", now)
		else
			tern.ui.mount("bar", { ui = "bar", slot = "statusbar.widget", model = now })
			tern.chrome.refresh()
		end
		shown = raw
	end
end

local function tick(cx)
	tern.timer(1000, tick)
	pcall(look, cx)
end
tern.timer(0, tick)
