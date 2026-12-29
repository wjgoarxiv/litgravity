local PARTS = { "mark", "state", "waiting", "title", "count", "skill" }

local function draw(ui, m)
	-- The skill of a route without a plan is its title already.
	local values = {
		mark = "🔥 LIT",
		state = m.state,
		waiting = m.waiting,
		title = m.title,
		count = m.count,
		skill = if m.skill == m.title then "" else m.skill,
	}
	for _, key in PARTS do
		ui.text(key, values[key])
		if values[key] == "" then
			ui.attr(key, "hidden", "")
		else
			ui.unset(key, "hidden")
		end
	end
	ui.classes("bar", if m.waiting == "" then "bar" else "bar turn")
	local facts = { "LitGravity · " .. m.state }
	if m.waiting ~= "" then
		table.insert(facts, "Waiting for you: " .. m.waiting)
	end
	if m.title ~= "" then
		table.insert(facts, if m.count == "" then m.title else m.title .. " · " .. m.count .. " done")
	end
	if m.skill ~= "" then
		table.insert(facts, "Skill: " .. m.skill)
	end
	ui.attr("bar", "title", table.concat(facts, "\n"))
end

return {
	mount = function(ui, m)
		ui.el("bar", "", "div")
		for _, key in PARTS do
			ui.el(key, "bar", "span")
			ui.classes(key, key)
		end
		draw(ui, m)
	end,
	update = draw,
}
