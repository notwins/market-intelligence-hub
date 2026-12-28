(() => {
  "use strict";
  const plots = new WeakMap();
  const fmtDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const compactDate = new Intl.DateTimeFormat("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
  const preciseBillions = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const axisBillions = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

  function formatPdfBillions(text, fixed = true) {
    return String(text).replace(/(?<![\w.])(\d[\d,]*(?:\.\d+)?)\s*B\b/g, (_, amount) =>
      (fixed ? preciseBillions : axisBillions).format(Number(amount.replaceAll(",", ""))) + " bil");
  }
  function date(value, compact = false) {
    if (!value) return "—";
    const when = new Date(value.length === 7 ? value + "-01" : value);
    return (value.length === 7 || compact ? compactDate : fmtDate).format(when);
  }

  function tickSize(value) {
    const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
    const fraction = value / magnitude;
    const step = [1, 2, 2.5, 5, 10].find(n => n >= fraction) || 10;
    return step * magnitude;
  }

  function scale(series, includeZero, tickCount = 4) {
    const values = series.flatMap(s => s.values.filter(Number.isFinite));
    if (!values.length) return null;
    let min = Math.min(...values);
    let max = Math.max(...values);
    if (includeZero || min < 0) {
      min = Math.min(0, min);
      max = Math.max(0, max);
    }
    const step = tickSize((max - min || Math.max(Math.abs(max) * .25, 1)) / tickCount);
    let floor = Math.floor(min / step) * step;
    let ceil = Math.ceil(max / step) * step;
    if (floor === ceil) ceil += step;
    return { floor, ceil, step };
  }

  function redraw(plot, output) {
    const { canvas, model } = plot;
    if (!model || (canvas.hidden && !model.onLayout)) return;
    const box = output || (canvas.hidden ? canvas.parentElement : canvas).getBoundingClientRect();
    const width = Math.round(box.width), height = Math.round(box.height);
    if (width < 10) return;
    const { dates, series, axis, bars, limits, marketStyle } = model;
    const compact = width < 460;
    const minimumLeft = marketStyle ? (compact ? 66 : 83) : (compact ? 56 : 73);
    const right = width - 18;
    const count = dates.length;
    function position(left) {
      const gutter = bars || model.sharedTimeline
        ? Math.min((right - left) / (count + 1) / 2, model.grouped ? 24 : 14) : 0;
      plot.position = { chartLeft: left + gutter, chartRight: right - gutter };
      model.onLayout?.(plot.position);
      return plot.position;
    }
    const top = 18;
    const bottom = height - 43;
    if (canvas.hidden || right <= minimumLeft || bottom <= top) {
      if (model.onLayout) position(minimumLeft);
      return;
    }
    const ratio = output ? 2 : Math.min(devicePixelRatio || 1, 2);
    const fullWidth = Math.round(width * ratio), fullHeight = Math.round(height * ratio);
    if (canvas.width !== fullWidth || canvas.height !== fullHeight) {
      canvas.width = fullWidth;
      canvas.height = fullHeight;
    }
    const raw = canvas.getContext("2d");
    const ctx = output?.commands ? recordChart(raw,output.commands) : raw;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const { floor, ceil, step } = limits;
    const labelSize = (compact ? 12 : 14) + (output ? 2 : 0);
    const theme = model.theme || {};
    const ink = theme.ink || "#334d3e";
    const fontFamily = output?.fontFamily || plot.fontFamily || "Segoe UI, system-ui, sans-serif";
    ctx.font = "600 " + labelSize + "px " + fontFamily;
    const axisMarks = [];
    for (let n = 0; floor + n * step <= ceil + step * .01 && n < 12; n++) {
      const value = +(floor + n * step).toPrecision(10);
      axisMarks.push({ value, label: axis(value) });
    }
    const longest = Math.max(0, ...axisMarks.map(({ label }) => ctx.measureText(label).width));
    const left = marketStyle && !output ? minimumLeft : Math.max(minimumLeft, Math.min(width * .39, Math.ceil(longest) + 13));
    const { chartLeft, chartRight } = position(left);
    const x = i => count === 1 ? (left + right) / 2 : chartLeft + i * (chartRight - chartLeft) / (count - 1);
    const y = value => bottom - (value - floor) * (bottom - top) / (ceil - floor);
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    for (const { value, label } of axisMarks) {
      const lineY = y(value);
      ctx.strokeStyle = value === 0 ? (theme.zero || "#8fa394") : (theme.grid || "#d2ded3");
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(left, lineY);
      ctx.lineTo(right, lineY);
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.fillText(label, left - 8, lineY);
    }
    if (model.annotations?.length) {
      ctx.save();
      ctx.globalAlpha = marketStyle ? .62 : .5;
      ctx.lineWidth = marketStyle ? 1.15 : 1;
      ctx.setLineDash(marketStyle ? [3, 5] : [2, 4]);
      for (const event of model.annotations) {
        const at = x(event.index);
        ctx.strokeStyle = event.color;
        ctx.beginPath();
        ctx.moveTo(at, top);
        ctx.lineTo(at, bottom);
        ctx.stroke();
      }
      ctx.restore();
    }
    function ticks(size) {
      return Array.from({ length: size }, (_, i) => {
        const index = size === 1 ? 0 : Math.round(i * (count - 1) / (size - 1));
        const label = model.axisLabels?.[index] ?? date(dates[index], true);
        const at = x(index);
        const length = ctx.measureText(label).width;
        const align = size === 1 ? "center" : i === 0 ? "left" : i === size - 1 ? "right" : "center";
        const start = at - (align === "center" ? length / 2 : align === "right" ? length : 0);
        return { label, at, align, start, end: start + length };
      });
    }
    let labels = ticks(Math.min(count, width < 480 ? 4 : width < 800 ? 6 : 8));
    while (labels.length > 2 && labels.some((tick, i) => i > 0 && tick.start < labels[i - 1].end + 6)) {
      labels = ticks(labels.length - 1);
    }
    ctx.fillStyle = ink;
    for (const { label, at, align } of labels) {
      ctx.textAlign = align;
      ctx.fillText(label, at, bottom + 21);
    }
    const positive = Array(count).fill(0), negative = Array(count).fill(0);
    for (const [seriesIndex, s] of series.entries()) {
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = marketStyle ? 3 : 2.6;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.setLineDash(s.dash || []);
      if (bars) {
        const groupWidth = Math.min((right - left) / Math.max(count, 1) * .7, model.grouped ? 46 : 25);
        const slot = model.grouped ? groupWidth / series.length : groupWidth;
        const bar = model.grouped ? slot * .82 : slot;
        const offset = model.grouped ? slot * (seriesIndex - (series.length - 1) / 2) : 0;
        for (const [i, point] of s.values.entries()) {
          if (!Number.isFinite(point)) continue;
          const offsets = point >= 0 ? positive : negative;
          const base = model.stacked ? offsets[i] : 0;
          if (model.stacked) offsets[i] += point;
          const bottomY = y(base), topY = y(base + point);
          ctx.fillRect(x(i) + offset - bar / 2, Math.min(bottomY, topY), bar, Math.max(1, Math.abs(bottomY - topY)));
        }
      } else {
        ctx.beginPath();
        let previous = false;
        for (const [i, point] of s.values.entries()) {
          if (Number.isFinite(point)) {
            if (previous) {
              if (model.step) ctx.lineTo(x(i), y(s.values[i - 1]));
              ctx.lineTo(x(i), y(point));
            } else ctx.moveTo(x(i), y(point));
          }
          previous = Number.isFinite(point);
        }
        ctx.stroke();
        // Points next to missing observations still have a visible mark.
        if (count > 1) s.values.forEach((point, index) => {
          if (Number.isFinite(point) && !Number.isFinite(s.values[index - 1]) && !Number.isFinite(s.values[index + 1])) {
            ctx.beginPath();
            ctx.arc(x(index), y(point), 2.6, 0, Math.PI * 2);
            ctx.fill();
          }
        });
      }
    }
    const cursor = x(plot.active);
    ctx.strokeStyle = theme.cursor || (marketStyle ? "#496550" : "#6a7d69");
    ctx.lineWidth = marketStyle ? 1.35 : 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(cursor, top);
    ctx.lineTo(cursor, bottom);
    ctx.stroke();
    ctx.setLineDash([]);
    if (model.stacked || model.grouped) return;
    for (const s of series) {
      const selected = s.values[plot.active];
      if (!Number.isFinite(selected)) continue;
      ctx.beginPath();
      ctx.arc(cursor, y(selected), marketStyle ? 5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.strokeStyle = "#fffefa";
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
    }
  }

  function span(text, tag = "span") {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  }

  function updateSelection(plot, active) {
    plot.active = Math.min(plot.model.dates.length - 1, Math.max(0, active));
    const selected = plot.model.dates[plot.active];
    const period = span(plot.model.selectionLabels?.[plot.active] ?? date(selected), "strong");
    plot.summary.replaceChildren(period);
    for (const s of plot.model.series) {
      const row = span("");
      const mark = document.createElement("i");
      mark.style.setProperty("--series-color", s.color);
      mark.setAttribute("aria-hidden", "true");
      row.append(mark, document.createTextNode(s.label + " "), span(Number.isFinite(s.values[plot.active]) ? plot.model.format(s.values[plot.active]) : "—", "b"));
      plot.summary.append(row);
    }
    const extra = plot.model.extra?.[plot.active];
    if (extra) plot.summary.append(span(extra));
    plot.actions?.sync(plot.active, plot.model.dates.length);
    redraw(plot);
    plot.model.onSelect?.(plot.active);
  }

  function createPlot(container) {
    const canvas = document.createElement("canvas");
    canvas.tabIndex = 0;
    const summary = document.createElement("div");
    summary.className = "nv-chart-values";
    summary.id = container.id + "-values";
    summary.setAttribute("role", "status");
    canvas.setAttribute("aria-describedby", summary.id);
    const placeholder = span("No data for this selection.", "p");
    placeholder.className = "nv-chart-empty";
    container.replaceChildren(canvas, summary, placeholder);
    const fontFamily = getComputedStyle(container).getPropertyValue("--nv-sans").trim();
    const plot = { canvas, summary, placeholder, fontFamily, active: 0 };
    const point = event => {
      if (!plot.position) return;
      const { chartLeft, chartRight } = plot.position;
      const last = plot.model.dates.length - 1;
      const relative = event.clientX - canvas.getBoundingClientRect().left;
      const index = Math.max(0, Math.min(last, Math.round((relative - chartLeft) / (chartRight - chartLeft) * last)));
      if (index !== plot.active) updateSelection(plot, index);
    };
    canvas.addEventListener("pointermove", event => {
      if (plot.actions?.held) return;
      if (event.pointerType === "mouse" || (plot.model.touchScrub && event.pointerType === "touch" && event.buttons)) point(event);
    });
    canvas.addEventListener("pointerup", point);
    canvas.addEventListener("keydown", event => {
      const offsets = { ArrowLeft: -1, ArrowRight: 1, PageUp: -4, PageDown: 4 };
      let index = plot.active + (offsets[event.key] ?? 0);
      if (event.key === "Home") index = 0;
      if (event.key === "End") index = plot.model.dates.length - 1;
      if (!Object.hasOwn(offsets, event.key) && event.key !== "Home" && event.key !== "End") return;
      event.preventDefault();
      updateSelection(plot, index);
    });
    new ResizeObserver(() => redraw(plot)).observe(container);
    plots.set(container, plot);
    // Only layouts that load the optional touch controls opt into this toolbar.
    plot.actions = window.HubChartActions?.mount(container, canvas, {
      step(offset) {
        if (plot.model?.limits) updateSelection(plot, plot.active + offset);
      },
      latest() {
        if (!plot.model?.limits) return;
        const i = plot.model.dates.findLastIndex((_, k) => plot.model.series.some(line => Number.isFinite(line.values[k])));
        if (i >= 0) updateSelection(plot, i);
      },
      resize() { redraw(plot); },
    });
    return plot;
  }

  function modelLimits(model) {
    const series = model.stacked ? [-1, 1].map(direction => ({
      values: model.dates.map((_, index) => {
        const points = model.series.map(s => s.values[index]).filter(Number.isFinite);
        return points.length ? points.reduce((sum, value) => sum + (direction * value > 0 ? value : 0), 0) : null;
      }),
    })) : model.series;
    const auto = scale(series, model.zero || model.bars, model.marketStyle ? 5 : 4);
    return auto && (model.domain || auto);
  }

  function render(container, model) {
    const plot = plots.get(container) || createPlot(container);
    const limits = modelLimits(model);
    plot.canvas.hidden = !limits;
    plot.actions?.setModel(model.title, Boolean(limits));
    plot.summary.hidden = !limits;
    plot.placeholder.hidden = Boolean(limits);
    plot.model = { ...model, limits };
    if (!limits) {
      redraw(plot);
      return;
    }
    plot.canvas.setAttribute("aria-label", model.title + ". Use the left and right arrow keys to review dates.");
    const last = model.dates.findLastIndex((_, index) => model.series.some(s => Number.isFinite(s.values[index])));
    updateSelection(plot, model.active ?? last);
  }

  function select(container, index) {
    const plot = plots.get(container);
    if (plot?.model.limits && index !== plot.active) updateSelection(plot, index);
  }

  function seek(container, position) {
    const plot = plots.get(container);
    if (!plot?.model.limits) return;
    const dates = plot.model.dates;
    const index = Number.isFinite(position)
      ? Math.round(Math.min(1, Math.max(0, position)) * (dates.length - 1))
      : dates.indexOf(position);
    if (index >= 0) select(container, index);
  }

  // Keep the chart's original geometry when the export target is jsPDF.
  // A WeakMap avoids copying these drawing records into the DOM or across downloads.
  const printDrawings = new WeakMap();
  function recordChart(ctx, commands) {
    let path = [];
    function stroke() {
      return { ink:ctx.strokeStyle, width:ctx.lineWidth, join:ctx.lineJoin, cap:ctx.lineCap, dash:ctx.getLineDash(), alpha:ctx.globalAlpha };
    }
    const record = {
      beginPath() { path = []; },
      moveTo(x,y) { path.push({ op:"m", c:[x,y] }); },
      lineTo(x,y) { path.push({ op:"l", c:[x,y] }); },
      arc(x,y,r) { path = [{ op:"circle", c:[x,y,r] }]; },
      fillRect(x,y,w,h) { commands.push({ kind:"rect", x,y,w,h, ink:ctx.fillStyle }); },
      stroke() { if (path.length) commands.push({ kind:"stroke", path, ...stroke() }); },
      fill() { if (path.length) commands.push({ kind:"fill", path, ink:ctx.fillStyle }); },
      fillText(value,x,y) {
        commands.push({ kind:"text", value:String(value), x,y, ink:ctx.fillStyle, align:ctx.textAlign,
          size:Number(ctx.font.match(/([\d.]+)px/)?.[1]) || 16, width:ctx.measureText(value).width });
      }
    };
    // The canvas still produces the exact PNG used by browser print and older consumers.
    return new Proxy(ctx, {
      get(target,key) {
        const value = target[key];
        if (typeof value !== "function") return value;
        return (...args) => { record[key]?.(...args); return value.apply(target,args); };
      },
      set(target,key,value) { target[key] = value; return true; }
    });
  }

  function drawPdfChart(pdf, image, left, top, width, height) {
    const source = printDrawings.get(image);
    if (!source || !(width>0 && height>0)) return false;
    // If the chart ever includes non-Latin labels, prefer its exact lossless snapshot.
    if (source.commands.some(c=>c.kind==="text" && /[^\x20-\xff€–—−‘’“”•…]/.test(c.value))) return false;
    const sx=width/source.width, sy=height/source.height;
    const x=v=>left+v*sx, y=v=>top+v*sy;
    const oldText=pdf.getTextColor(), oldSize=pdf.getFontSize(), oldFont=pdf.getFont();
    pdf.saveGraphicsState();
    try {
      for (const c of source.commands) {
        if (c.kind==="text") {
          pdf.setFont("helvetica","bold");
          pdf.setFontSize(c.size*sy*pdf.internal.scaleFactor);
          pdf.setTextColor(c.ink);
          const label = c.value.replaceAll("−","-"), w=c.width*sx;
          const offset = c.align==="right"?w:c.align==="center"?w/2:0;
          if (w>0) pdf.text(label,x(c.x)-offset,y(c.y+c.size*.34),{ horizontalScale:w/pdf.getTextWidth(label) });
        } else if (c.kind==="rect") {
          pdf.setFillColor(c.ink);
          pdf.rect(x(c.x),y(c.y),c.w*sx,c.h*sy,"F");
        } else {
          const fill=c.kind==="fill";
          if (fill) pdf.setFillColor(c.ink);
          else {
            if(c.alpha<1) {
              pdf.saveGraphicsState();
              pdf.setGState(new pdf.GState({"stroke-opacity":c.alpha}));
            }
            pdf.setDrawColor(c.ink);
            pdf.setLineWidth(c.width*sx);
            pdf.setLineCap(c.cap); pdf.setLineJoin(c.join);
            pdf.setLineDashPattern(c.dash.map(v=>v*sx),0);
          }
          if (c.path[0].op==="circle") {
            const [cx,cy,r]=c.path[0].c;
            pdf.ellipse(x(cx),y(cy),r*sx,r*sy,fill?"F":"S");
          } else {
            pdf.path(c.path.map(({op,c:[px,py]})=>({op,c:[x(px),y(py)]})));
            if(fill) pdf.fill(); else pdf.stroke();
          }
          if (!fill && c.alpha<1) pdf.restoreGraphicsState();
        }
      }
    } finally {
      pdf.restoreGraphicsState();
      pdf.setTextColor(oldText); pdf.setFontSize(oldSize); pdf.setFont(oldFont.fontName,oldFont.fontStyle);
    }
    return true;
  }

  function printChart(container, { width = 490, height = 275, transform } = {}) {
    const plot = plots.get(container);
    if (!plot?.model.limits) return null;
    const canvas = document.createElement("canvas");
    const { onLayout, ...original } = plot.model;
    const model = transform ? transform(original) : original;
    if (!model) return null;
    if (model !== original) model.limits = modelLimits(model);
    if (!model.limits) return null;
    const fontFamily = getComputedStyle(container).getPropertyValue("--nv-sans").trim();
    const printModel = { ...model, axis: value => formatPdfBillions(model.axis(value), false) };
    const commands = [];
    redraw({ canvas, model: printModel, active: model.printActive ?? plot.active }, { width, height, fontFamily, commands });
    const image = document.createElement("img");
    image.src = canvas.toDataURL("image/png");
    image.alt = model.title;
    printDrawings.set(image,{ width,height,commands });
    return { image, caption: model.printCaption, series: model.series.map(({ label, color, dash }) => ({ label, color, dash })) };
  }

  window.NvidiaCharts = { render, date, select, seek, printChart, drawPdfChart, formatPdfBillions };
})();
