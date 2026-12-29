-- The half beside the chats. A chat ends with its pane's command, and agy tells its hooks nothing then, so the pane's file
-- goes here. phone.luau draws the cards for phones.
local tern = require("tern")
local panes = require("./panes")
local phone = require("./phone")

local function forget(ev)
	pcall(function()
		tern.fs.remove(panes.file(ev.pane))
	end)
	phone.forget(ev.pane)
end

tern.on("command_finished", forget)
tern.on("pane_exited", forget)

if panes.phone and panes.tern then
	phone.start(panes.phone, panes.tern)
end
