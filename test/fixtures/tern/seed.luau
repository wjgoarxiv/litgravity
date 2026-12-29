-- Appended to a test copy of window.luau: palette commands that write the focused pane's file as the hooks would. A
-- headless pane has no TERN_PANE, so only the window knows its number.
local function seed(id: string, file: { [string]: any } | string, age_ms: number?)
	tern.command({
		id = id,
		title = "Seed " .. id,
		run = function(cx)
			if type(file) == "table" then
				file.version = 1
				file.session = "conv-test"
				file.at = os.time() * 1000 - (age_ms or 0)
			end
			tern.fs.write(panes.file(cx.session:focused()), if type(file) == "table" then tern.json.encode(file) else file)
		end,
	})
end

local plan = { state = "WORK", title = "csv-export", done = 2, total = 5, skill = "debugging" }
seed("plan", plan)
seed("question", { state = "YOUR TURN", waiting = "a question", title = "lit-plan", skill = "lit-plan" })
seed("long", {
	state = "YOUR TURN",
	waiting = "approval of 2 steps",
	title = "내보내기-기능을-처음부터-다시-만들고-모든-형식을-지원하는-아주-긴-계획-이름",
	done = 12,
	total = 40,
	skill = "start-work",
})
seed("broken", "{ not json")
seed("old", table.clone(plan), 25 * 60 * 60 * 1000)
