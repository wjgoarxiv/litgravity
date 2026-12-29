-- A chat ends with its pane's command, and agy tells its hooks nothing then, so the pane's file goes here.
local tern = require("tern")
local panes = require("./panes")

local function forget(ev)
	pcall(function()
		tern.fs.remove(panes.file(ev.pane))
	end)
end

tern.on("command_finished", forget)
tern.on("pane_exited", forget)
