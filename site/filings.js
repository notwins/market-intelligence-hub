(() => {
  const ui = {
    search: document.querySelector("#company-search"),
    universe: document.querySelector("#universe"),
    form: document.querySelector("#form-filter"),
    rows: document.querySelector("#filings-rows"),
    status: document.querySelector("#source-status"),
    matches: document.querySelector("#match-count"),
  };
  const reportTypes = ["Annual", "Quarterly", "13F"];

  function text(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  }

  function companyRow(company) {
    const row = document.createElement("tr");
    const title = text("th", company.company);
    title.scope = "row";
    title.append(text("small", company.listings.join(" · ")));
    row.append(title);
    for (const type of reportTypes) {
      const cell = document.createElement("td");
      const reports = company.filings[type] || [];
      for (const report of reports) {
        const block = document.createElement("div");
        const link = text("a", report.form);
        const url = new URL(report.filing_url);
        if (url.protocol !== "https:") continue;
        link.href = url.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        block.append(link, text("small", report.period_end));
        cell.append(block);
      }
      if (!cell.childElementCount) cell.textContent = "—";
      row.append(cell);
    }
    return row;
  }

  function start(data) {
    if (data.schema !== 1 || !Array.isArray(data.companies) || !data.companies.length) {
      throw new Error("Invalid filings index");
    }
    const companies = data.companies.slice().sort((a, b) => a.company.localeCompare(b.company));
    const reviewDate = new Date(data.checked + "T00:00:00Z");
    const date = new Intl.DateTimeFormat("en-SG", { dateStyle: "long", timeZone: "UTC" }).format(reviewDate);
    ui.status.textContent = "SEC submissions checked " + date;

    function render() {
      const query = ui.search.value.toLowerCase().trim();
      const matching = companies.filter(company =>
        (!ui.universe.value || company.universes.includes(ui.universe.value))
        && (!ui.form.value || company.filings[ui.form.value]?.length)
        && [company.company, ...company.listings].join(" ").toLowerCase().includes(query)
      );
      ui.rows.replaceChildren(...matching.map(companyRow));
      ui.matches.textContent = matching.length ? matching.length + " of " + companies.length + " companies" : "No companies match these filters.";
    }
    for (const control of [ui.search, ui.universe, ui.form]) {
      control.disabled = false;
      control.addEventListener("input", render);
    }
    render();
  }

  fetch("data/company-filings.json")
    .then(response => {
      if (!response.ok) throw new Error("Filing index request failed");
      return response.json();
    })
    .then(start)
    .catch(() => {
      ui.status.textContent = "The filing index is temporarily unavailable. Reload to try again.";
    });
})();
