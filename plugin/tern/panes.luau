-- Where the hooks leave one file per pane, and where the sheet for phones goes. `litgravity tern install` writes both, and
-- Tern's own command, into config.json beside this file.
local tern = require("tern")

local ok, config = pcall(function()
	return tern.json.decode(tern.fs.read(tern.plugin.dir .. "/config.json", 4096))
end)
local function word(name: string): string?
	local value = if ok and type(config) == "table" then config[name] else nil
	return if type(value) == "string" and value ~= "" then value else nil
end

local dir = word("dir") or (tern.getenv("HOME") or "") .. "/.local/state/litgravity/tern"

-- The copy in Tern for Windows of a LitGravity that lives in WSL (lib/tern-windows.mjs). `dir` is a network path there, and
-- a look at it wakes a sleeping WSL, so nothing is read for a pane that does not run in it.
local wsl = ok and type(config) == "table" and config.wsl == true

return {
	dir = dir,
	wsl = wsl,
	phone = word("phone"), -- absent when the second plugin could not go in; then nothing is drawn for phones
	tern = word("tern"),
	release = word("release"),
	file = function(pane: number): string
		return string.format("%s/%d.json", dir, pane)
	end,
	--- Whether the pane runs where the hooks do: the folder of a WSL pane is a Linux path.
	near = function(info: { cwd: string? }): boolean
		return not wsl or string.sub(info.cwd or "", 1, 1) == "/"
	end,
}
