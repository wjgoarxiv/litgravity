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

if not panes.wsl then
	tern.on("command_finished", forget)
	tern.on("pane_exited", forget)
else
	local linux: { [number]: boolean } = {} -- the panes that run in WSL
	local closed: { number } = {}
	local function runs_wsl(program: string?): boolean
		return string.match(string.lower(program or ""), "wsl") ~= nil
	end
	for _, info in tern.pane.list() do
		if runs_wsl(info.program) then
			linux[info.pane] = true
		end
	end
	-- WSL passes on only the variables WSLENV names, so without this agy's hooks never learn the number of their pane.
	tern.on("spawn", function(spec)
		if not runs_wsl(spec.program) then
			return nil
		end
		local pane = tonumber(spec.env.TERN_PANE)
		if pane then
			linux[pane] = true
		end
		local passed = spec.env.WSLENV or tern.getenv("WSLENV") or ""
		if string.match(":" .. passed .. ":", ":TERN_PANE[:/]") then
			return nil
		end
		spec.env.WSLENV = if passed == "" then "TERN_PANE/u" else passed .. ":TERN_PANE/u"
		return spec
	end)
	-- When WSL shuts down its panes close, and reaching for their files would start it again. They go with the next command
	-- that ends in WSL.
	tern.on("pane_exited", function(ev)
		if linux[ev.pane] then
			linux[ev.pane] = nil
			table.insert(closed, ev.pane)
		end
	end)
	tern.on("command_finished", function(ev)
		if linux[ev.pane] then
			forget(ev)
			for _, pane in closed do
				forget({ pane = pane })
			end
			closed = {}
		end
	end)
end

if panes.phone and panes.tern then
	phone.start(panes.phone, panes.tern)
end
