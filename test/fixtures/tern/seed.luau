-- Appended to a test copy of window.luau: palette commands that give the focused pane a file the hooks wrote, from
-- `<state>/seeds`. "Measure" times one look.
local seeds = panes.file(0):gsub("[^/]+$", "seeds/")
for _, name in tern.fs.list(seeds) do
	local id = name:gsub("%.json$", "")
	tern.command({
		id = id,
		title = "Seed " .. tern.plugin.id .. " " .. id,
		run = function(cx)
			local body = tern.fs.read(seeds .. name)
			tern.fs.write(panes.file(cx.session:focused()), (body:gsub('"at":%d+', string.format('"at":%d', os.time() * 1000 - (if id == "old" then 25 * 3600 * 1000 elseif id == "quiet" then 31 * 60 * 1000 else 0)), 1)))
		end,
	})
end
tern.command({
	id = "forget",
	title = "Forget every file",
	run = function()
		for _, name in tern.fs.list(seeds .. "..") do
			if name:match("^%d+%.json$") then tern.fs.remove(seeds .. "../" .. name) end
		end
	end,
})
tern.command({
	id = "measure",
	title = "Measure a look",
	run = function(cx)
		local file = panes.file(cx.session:focused())
		local body = tern.fs.read(file)
		local function median(change)
			local took = {}
			for k = 1, 3 do -- one command has 50 ms for all of them, also on a busy computer
				if change then tern.fs.write(file, (body:gsub('"title":"', '"title":"' .. k, 1))) end
				local from = os.clock()
				look(cx)
				table.insert(took, (os.clock() - from) * 1000)
			end
			table.sort(took)
			return { median = took[2], worst = took[3] }
		end
		local kept = median(false)
		tern.fs.write(seeds .. "../measured.txt", tern.json.encode({ same = kept, changed = median(true) }))
		tern.fs.write(file, body)
	end,
})
