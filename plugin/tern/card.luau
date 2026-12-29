-- The card's elements; window.luau hands it a checked model. `tern.kit.view` sends only what changed since the last model, so a tick of the clock is one text.
-- A fact the model does not have is not drawn.

local kit = tern.kit
local view = kit.view()

local HELPER = { running = "●", waiting = "○", back = "✓", failed = "✗", blocked = "!", paused = "‖" }
local REST = { { name = "○ PLAN" }, { name = "○ WORK" }, { name = "○ REVIEW" } }
-- Half a sun in three stripes, stars beside it and the sea at its foot. The colours are in card.css.
local SCENE = [[<svg viewBox="0 0 170 60" width="170" height="60">
<path class="s1" d="M39 23A62 52 0 0 1 131 23Z"/>
<path class="s2" d="M36 26H134A62 52 0 0 1 143.6 41H26.4A62 52 0 0 1 36 26Z"/>
<path class="s3" d="M25.3 44H144.7A62 52 0 0 1 147 58H23A62 52 0 0 1 25.3 44Z"/>
<path class="star" d="M12 8V16M8 12H16M156 6V14M152.5 8L159.5 12M159.5 8L152.5 12M150 27V31M148 29H152"/>
<path class="star far" d="M166 20H167.5M160 36H161.5"/>
<path class="star far fore" d="M22 28H23.5M4 33H5.5M28 6H29.5"/>
<path class="sea" d="M0 51H5M8 51Q10 48 12 51T16 51M150 51Q152 48 154 51T158 51M161 51H165M168 51H169"/>
</svg>]]
-- The same sea in the last row, out to the words on its left, where it fades. One stretch is 96 px long.
local SEA = '<svg viewBox="0 0 672 20" width="672" height="20">'
for k = 0, 6 do
	SEA ..= string.format('<path class="sea" transform="translate(%d 0)" d="M0 11H5M14 11q3.5 -4 7 0t7 0t7 0M43 11H57M66 11q2.5 -3 5 0t5 0M85 11H88"/>', k * 96)
end
SEA ..= "</svg>"

local function piece(parent, key, class, text)
	return kit.el(parent, key, "span", { class = class, text = text })
end
-- A bundle may not set `style`, so a drawing covers the part that is not full; the colours below it are in card.css.
local function gauge(parent, key, percent, class)
	local full = math.clamp(math.round(percent), 0, 100)
	kit.el(parent, key, "span", {
		class = "gauge " .. class,
		svg = string.format('<svg viewBox="0 0 100 10" preserveAspectRatio="none"><path class="empty" d="M%d 0H101V10H%dZ"/></svg>', full, full),
	})
end
--- Words with `commands` between backticks: those are bright.
local function words(parent, key, class, text)
	local line = kit.el(parent, key, "span", { class = "words " .. class })
	local k = 0
	for plain, bright in string.gmatch(text .. "``", "([^`]*)`([^`]*)`") do
		k += 1
		if plain ~= "" then piece(line, "p" .. k, "", plain) end
		if bright ~= "" then piece(line, "b" .. k, "cmd", bright) end
	end
end
local function heat(percent)
	return if percent >= 90 then "bad" elseif percent >= 70 then "warn" else ""
end

local function path(row, stages)
	for k, stage in stages do
		if k > 1 then
			kit.el(row, "rail" .. k, "i", { class = "rail k" .. k - 1, ["data-state"] = stages[k - 1].state or "rest" })
		end
		local sign = if stage.state == "done" then " ✓" else ""
		kit.el(row, "stage" .. k, "span", { class = "stage k" .. k, ["data-state"] = stage.state or "rest", text = stage.name .. sign })
	end
end

local function skills(row, m)
	if m.skills then
		piece(row, "name", "dim", "skills")
		for k, skill in m.skills do
			piece(row, k, if skill.now then "chip now" else "chip", skill.id)
		end
	elseif m.note then
		words(row, "note", "dim", m.note)
	end
end

local function step(row, m)
	if m.total or m.waiting or (m.note and m.skills) or m.next then piece(row, "lead", "dim lead", "└") end
	if m.total then
		piece(row, "task", "dim unit", "task")
		piece(row, "count", "count", string.format("%d/%d", m.done, m.total))
		gauge(row, "gauge", 100 * m.done / math.max(1, m.total), "task")
	end
	if m.waiting then
		words(row, "waiting", "", m.waiting)
	elseif m.next then
		piece(row, "next", "dim", "next ▸")
		piece(row, "what", "words what", m.next)
	elseif m.note and m.skills then
		words(row, "note", "dim", m.note)
	end
	kit.el(row, "grow", "i", { class = "grow" })
	if m.tool then
		-- A turning ring for what runs now, the status line's `›` for the last tool that came back.
		if m.tool.running then kit.el(row, "spin", "i", { class = "spin" }) else piece(row, "last", "last", "›") end
		piece(row, "tool", "tool", m.tool.name)
		piece(row, "time", "dim", "· " .. m.tool.time)
	end
end

local function foot(low, m)
	-- Its pieces wrap: one that has no room falls into a second line, which is cut away whole. The last in sight draws the edge.
	local list = kit.el(low, "facts", "span", { class = "facts" })
	for k, one in m.foot or {} do
		local fact = kit.el(list, k, "span", { class = "fact " .. one.kind })
		if k > 1 then piece(fact, "dot", "dot", "·") end
		if one.kind == "ctx" then
			piece(fact, "name", "dim", "ctx")
			piece(fact, "value", "value " .. heat(one.percent), string.format("%d%%", one.percent))
			gauge(fact, "gauge", one.percent, heat(one.percent))
			if one.size then piece(fact, "size", "dim", one.size) end
		elseif one.kind == "limit" then
			local quarter = math.clamp(math.ceil(one.percent / 25), 1, 4)
			piece(fact, "moon", "moon " .. heat(one.percent), ({ "◔", "◑", "◕", "●" })[quarter])
			piece(fact, "name", "dim", one.name)
			piece(fact, "value", "value " .. heat(one.percent), string.format("%d%%", one.percent))
		else
			if one.kind == "git" then piece(fact, "name", "dim", "git") end
			piece(fact, "value", "value", one.text)
		end
	end
end

local function render(ui, m)
	view.render(ui, "", nil, function(root)
		local card = kit.el(root, "card", "div", { class = if m.folded then "card folded" else "card", ["data-look"] = m.look })
		kit.el(card, "sky", "i", { class = "sky" })
		kit.el(card, "left", "i", { class = "side left" })
		kit.el(card, "right", "i", { class = "side right" })

		local top = kit.el(card, "top", "div", { class = "edge top" })
		kit.el(top, "mark", "button", {
			class = "mark", text = "🔥 LIT", ["aria-expanded"] = if m.folded then "false" else "true", title = if m.folded then "Unfold" else "Fold",
			on = { click = function(inner) inner.send("card", "fold", "") end },
		})
		piece(top, "dot", "dot", "·")
		piece(top, "title", "title", m.title)
		if m.club then piece(top, "club", "club", "★ club") end
		if m.age then piece(top, "age", "dim age", m.age) end
		-- In one row: what waits, or how far it is.
		if m.waiting then words(top, "brief", "brief wait", m.waiting) elseif m.total then piece(top, "brief", "brief count", string.format("%d/%d", m.done, m.total)) end
		local line = kit.el(top, "line", "i", { class = "line" })
		for k, lane in m.lanes or {} do
			kit.el(line, k, "i", { class = "lane k" .. k, ["data-state"] = lane })
		end
		kit.el(line, "comet", "i", { class = "comet" })
		piece(top, "state", "state", m.state .. (if m.look == "idle" then " ○" elseif m.look == "done" then " ✓" elseif m.look == "rewind" then "" else " ●"))

		local body = kit.el(card, "body", "div", { class = "body" })
		kit.el(body, "scene", "div", { class = "scene", svg = SCENE, ["aria-hidden"] = "true" })
		path(kit.el(body, "path", "div", { class = "row path" }), m.stages or REST)
		-- With nothing to tell between the stages and the skills, the skills move up and the sea has the last row alone.
		local quiet = not (m.total or m.waiting or m.next or m.tool or (m.note and m.skills))
		if quiet then
			skills(kit.el(body, "still", "div", { class = "row still" }), m)
		else
			step(kit.el(body, "step", "div", { class = "row step" }), m)
		end
		for k, one in m.helpers do
			local row = kit.el(body, "helper" .. k, "div", { class = "row helper", ["data-state"] = one.state })
			piece(row, "tree", "dim", if k == #m.helpers then "└─" else "├─")
			piece(row, "sign", "sign", HELPER[one.state] or "●")
			piece(row, "name", "name", one.name)
			if one.total then
				gauge(row, "gauge", 100 * one.done / math.max(1, one.total), "helper")
				piece(row, "count", "count", string.format("%d/%d", one.done, one.total))
			else
				kit.el(row, "rail", "i", { class = "rail" })
			end
			piece(row, "state", "sign", one.state)
			if k == #m.helpers and m.more > 0 then piece(row, "more", "dim more", string.format("+%d more", m.more)) end
		end
		local shore = kit.el(body, "skills", "div", { class = "row skills" })
		if not quiet then skills(shore, m) end
		kit.el(shore, "sea", "span", { class = "waves", svg = SEA, ["aria-hidden"] = "true" })

		local low = kit.el(card, "low", "div", { class = "edge low" })
		foot(low, m)
		kit.el(low, "line", "i", { class = "line" })
	end)
end

-- An error here would put Tern's own text and two buttons in the bar, and the window half would not hear of it.
local function draw(ui, m)
	pcall(render, ui, m)
end

return { mount = draw, update = draw, event = function(ui, ev) view.event(ui, ev) end }
