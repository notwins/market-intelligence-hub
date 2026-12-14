(() => {
  "use strict";

  const pickers = new WeakMap();
  const previewLimit = 5;

  function element(tag, text = "", className = "") {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function choice(name, tickers, mark, compact = false) {
    const row = element("span", "", "nv-pair-group-choice");
    row.append(element("span", name));
    if (!tickers.length) return row;
    const logos = element("span", "", "mih-company-logos");
    const visible = compact ? tickers.slice(0, previewLimit) : tickers;
    logos.append(...visible.map(mark));
    if (visible.length < tickers.length) {
      const remaining = tickers.length - visible.length;
      const count = element("span", "+" + remaining, "nv-peer-logo-count");
      count.setAttribute("aria-label", remaining + " more companies");
      logos.append(count);
    }
    row.append(logos);
    return row;
  }

  function addGroups(host, groups, select, mark, change, isFixed) {
    const summary = element("summary", "Add more groups");
    const count = element("span");
    summary.append(count);
    const list = element("div", "", "nv-pair-extra-groups");
    host.classList.add("nv-pair-more", "nv-peer-more");
    host.replaceChildren(summary, list);
    const options = Object.entries(groups).map(([name, tickers]) => {
      const input = element("input");
      input.type = "checkbox";
      input.value = name;
      const label = element("label", "", "nv-pair-extra-group");
      label.append(input, choice(name, tickers, mark));
      list.append(label);
      return { name, tickers, label, input };
    });
    const included = () => options.filter(({ name, input }) => name !== select.value && input.checked);
    function update() {
      for (const { name, label } of options) label.hidden = name === select.value;
      host.hidden = isFixed();
      if (host.hidden) host.open = false;
      const selected = included().length;
      count.textContent = selected ? selected + " added" : "";
    }
    list.addEventListener("change", change);
    return { update, included };
  }

  function mount(select, { members, groups, mark }) {
    pickers.get(select)?.remove();
    const events = new AbortController();
    const listen = { signal: events.signal };
    const label = select.labels[0];
    const title = element("span", label.firstChild.textContent.trim(), "nv-peer-field-label");
    title.id = select.id + "-label";
    const field = element("div", "", "nv-peer-field");
    const picker = element("details", "", "nv-pair-picker");
    picker.id = select.id + "-picker";
    const summary = element("summary");
    const current = element("span");
    current.id = select.id + "-current";
    summary.setAttribute("aria-labelledby", title.id + " " + current.id);
    summary.append(current);
    const menu = element("div", "", "nv-pair-group-menu");
    menu.setAttribute("role", "group");
    menu.setAttribute("aria-labelledby", title.id);
    picker.append(summary, menu);
    field.append(title, picker);
    label.before(field);
    label.classList.add("nv-native-peer-field");

    const dispatchChange = () => select.dispatchEvent(new Event("change", { bubbles: true }));
    for (const option of select.options) {
      const button = element("button");
      button.type = "button";
      button.value = option.value;
      button.append(choice(option.text, members.get(option.value), mark));
      button.addEventListener("click", () => {
        picker.open = false;
        select.value = option.value;
        dispatchChange();
        summary.focus();
      });
      menu.append(button);
    }

    const more = select.dataset.peerMore && document.getElementById(select.dataset.peerMore);
    const isFixed = () => select.value === "all" || select.value === "none";
    const extras = more && addGroups(more, groups, select, mark, dispatchChange, isFixed);
    const additions = () => isFixed() ? [] : extras?.included() ?? [];
    pickers.set(select, {
      members: () => [...new Set([
        ...members.get(select.value),
        ...additions().flatMap(entry => entry.tickers),
      ])],
      name: () => [select.selectedOptions[0].text, ...additions().map(entry => entry.name)].join(" + "),
      remove() { events.abort(); field.remove(); },
    });
    function update() {
      const selected = select.selectedOptions[0];
      current.replaceChildren(choice(selected.text, members.get(selected.value), mark, true));
      for (const button of menu.children) button.setAttribute("aria-current", String(button.value === selected.value));
      extras?.update();
    }
    select.addEventListener("change", update, listen);
    update();
    picker.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !picker.open) return;
      event.preventDefault();
      picker.open = false;
      summary.focus();
    }, listen);
    document.addEventListener("click", event => {
      if (picker.open && !picker.contains(event.target)) picker.open = false;
    }, listen);
    picker.addEventListener("focusout", event => {
      if (event.relatedTarget && !picker.contains(event.relatedTarget)) picker.open = false;
    }, listen);
  }

  window.NvidiaPeerControls = {
    mount,
    peers: select => pickers.get(select).members(),
    name: select => pickers.get(select).name(),
  };
})();
