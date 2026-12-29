-- The cards for a phone. It runs no plugin of this computer, but Tern hands it the style files of each. So this writes the
-- cards of all chats into the style file of a second small plugin (../tern-phone) and has Tern read that one again.
local tern = require("tern")
local panes = require("./panes")
local facts = require("./facts")
local card = require("./card")

local EVERY_MS = 5000
local ALONE_S = 60 -- between two sheets while no phone is connected
local DAY_S = 24 * 60 * 60
local ROOM = 240 * 1024 -- bytes; Tern takes 256 KB of styles from a plugin
local STEP = 10 -- minutes; so the time until a limit starts anew changes the sheet seldom
local PLACES = 6 -- a phone numbers its computers, and this one may be any of the first ones
local HIGH, LOW = 72057594, 37927936 -- the digits of 2^56 in two parts, as a number is exact only up to 2^53

-- What each chat's own input shows (context, model, limits). Only the window half can read it, so it sends it here.
local inputs: { [number]: { [string]: any } } = {}

-- A phone shows one pane. Its icon at the top names it: the computer's number times 2^56, plus the pane's own number.
local function selector(pane: number): string
	local names = {}
	for place = 1, PLACES do
		local low = place * LOW + pane
		table.insert(names, string.format('[data-pane="%d%09d"]', place * HIGH + low // 1e9, low % 1e9))
	end
	return string.format("html.tn-phone:has(#tn-ph-dk .d0:is(%s)) .tn-pane.agent:not(.off)", table.concat(names, ","))
end

local function chats(now: number): { any }
	local out, seen = {}, {}
	for _, name in tern.fs.list(panes.dir) do
		local pane = tonumber(string.match(name, "^(%d+)%.json$"))
		local ok, found = pcall(function()
			return facts.read(tern.fs.read(panes.file(pane :: number), 65536))
		end)
		if pane and ok then seen[pane] = true end
		if pane and ok and found and math.abs(now - found.at / 1000) <= DAY_S then
			table.insert(out, { pane = pane, facts = found })
		end
	end
	for pane, input in inputs do
		if input.empty and not seen[pane] then
			table.insert(out, { pane = pane, facts = facts.blank(now, panes.release) })
		end
	end
	table.sort(out, function(a, b)
		return a.facts.at > b.facts.at
	end)
	return out
end

--- The sheet: a card for each chat, the latest ones first, until Tern has no room for more.
local function sheet(now: number): string
	local out, bytes = {}, 0
	for _, chat in chats(now) do
		local model = facts.view(chat.facts, inputs[chat.pane] or {}, now, STEP)
		-- Each change goes to the phone whole, so what changes by the minute stays out and nothing moves.
		model.motion, model.tool, model.began, model.phone = "off", nil, nil, true
		model.empty = not model.last and (inputs[chat.pane] or {}).empty == true
		for _, helper in model.helpers do
			helper.time = nil
		end
		local rules = string.format("@scope (%s) {\n%s\n}", selector(chat.pane), (card.sheet(":scope", model, "", {})))
		bytes += #rules
		if bytes > ROOM then
			break
		end
		table.insert(out, rules)
	end
	return table.concat(out, "\n")
end

local function connected(said: string): boolean
	for _, client in tern.json.decode(said).clients do
		if client.kind == "remote" or client.identity.hops[1].method ~= "local" then
			return true
		end
	end
	return false
end

local function start(file: string, program: string)
	tern.on("message", function(ev)
		if type(ev.data) == "table" and type(ev.data.pane) == "number" and type(ev.data.input) == "table" then
			inputs[ev.data.pane] = ev.data.input
		end
		return true
	end)
	local last: string? = nil
	local at = 0
	local function hand(css: string)
		tern.fs.write(file, css)
		last, at = css, os.time()
		tern.process.run({ program, "plugin", "reload", "litgravity-phone" }, { timeout_ms = 20000 }, function() end)
	end
	-- Only a change costs anything. A phone that is there gets it at once; else it is written once a minute, so that one
	-- which comes later does not begin with an old card.
	local function look()
		tern.timer(EVERY_MS, look)
		pcall(function()
			local css = sheet(os.time())
			if css == last then
				return
			elseif os.time() - at >= ALONE_S then
				hand(css)
				return
			end
			tern.process.run({ program, "inspect", "--json" }, { timeout_ms = 4000 }, function(result)
				pcall(function()
					if connected(result.stdout) then
						hand(css)
					end
				end)
			end)
		end)
	end
	tern.timer(0, look)
end

return {
	start = start,
	forget = function(pane: number)
		inputs[pane] = nil
	end,
}
