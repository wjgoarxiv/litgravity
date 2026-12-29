-- Where the hooks leave one file per pane. `litgravity tern install` writes the folder into config.json beside this file.
local tern = require("tern")

local function folder(): string
	local ok, config = pcall(function()
		return tern.json.decode(tern.fs.read(tern.plugin.dir .. "/config.json", 4096))
	end)
	if ok and type(config) == "table" and type(config.dir) == "string" and config.dir ~= "" then
		return config.dir
	end
	return (tern.getenv("HOME") or "") .. "/.local/state/litgravity/tern"
end

local dir = folder()

return {
	file = function(pane: number): string
		return string.format("%s/%d.json", dir, pane)
	end,
}
