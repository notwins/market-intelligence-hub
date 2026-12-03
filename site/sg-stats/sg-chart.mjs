import {consecutive, formatPeriod, formatValue, isEstimate, monthIndex, STATUS_LABELS} from './sg-data.mjs';
import {formatScore} from './sg-risk-model.mjs';

const MONTH_STEP = [1, 2, 3, 6, 12, 24, 36, 60, 120, 240, 360, 600];

function yTicks(values) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const padding = (high - low) * .07 || Math.max(Math.abs(low) * .06, .05);
  const min = low - padding;
  const max = high + padding;
  const target = (max - min) / 5;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = magnitude * [1, 2, 2.5, 5, 10].find(n => n >= target / magnitude);
  const first = Math.floor(min / step);
  const last = Math.ceil(max / step);
  return Array.from({length: last - first + 1}, (_, i) => Number(((first + i) * step).toPrecision(12)));
}

function dateTicks(start, end, width) {
  const desired = Math.max(2, Math.floor(width / 83));
  const day = 86_400_000;
  const days = (Date.parse(end) - Date.parse(start)) / day;
  if (days && days < 90) {
    const step = [1, 2, 3, 7, 14, 21, 28, 42, 60].find(interval => interval >= days / desired);
    const label = new Intl.DateTimeFormat('en-SG', {day: 'numeric', month: 'short', timeZone: 'UTC'});
    const first = new Date(start).getTime();
    return Array.from({length: Math.floor(days / step) + 1}, (_, i) => {
      const timestamp = first + i * step * day;
      return {timestamp, label: label.format(timestamp)};
    });
  }
  const count = monthIndex(end) - monthIndex(start);
  const step = MONTH_STEP.find(interval => interval >= count / desired) || MONTH_STEP.at(-1);
  const first = Math.ceil(monthIndex(start) / step) * step;
  const ticks = [];
  for (let month = first; month <= monthIndex(end); month += step) {
    const year = Math.floor(month / 12);
    const iso = year + '-' + String(month % 12 + 1).padStart(2, '0') + '-01';
    if (iso >= start && iso <= end) {
      ticks.push({timestamp: Date.parse(iso), label: step >= 12 ? String(year) : formatPeriod(iso.slice(0, 7), 'Monthly')});
    }
  }
  return ticks;
}

function pointNearest(points, time) {
  let left = 0, right = points.length - 1;
  while (left < right) {
    const middle = Math.floor((left + right) / 2);
    if (points[middle].timestamp < time) left = middle + 1;
    else right = middle;
  }
  return left && time - points[left - 1].timestamp <= points[left].timestamp - time ? left - 1 : left;
}

function drawGuides(context, rows, frequency, x, y) {
  const runs = [];
  let segment = [];
  for (const point of rows) {
    if (point.z === null || (segment.length && !consecutive(segment.at(-1), point, frequency))) {
      if (segment.length) runs.push(segment);
      segment = [];
    }
    if (point.z !== null) segment.push(point);
  }
  if (segment.length) runs.push(segment);
  const trace = (points, multiplier) => {
    for (const point of points) context.lineTo(x(point.timestamp), y(point.mean + multiplier * point.sd));
  };
  for (const run of runs) {
    if (run.length > 1) {
      context.beginPath();
      trace(run, 1);
      trace(run.slice().reverse(), -1);
      context.closePath();
      context.fillStyle = 'rgba(42, 111, 133, .13)';
      context.fill();
    }
    for (const multiplier of [-2, -1, 0, 1, 2]) {
      context.beginPath();
      const first = run[0];
      const offset = run.length === 1 ? 4 : 0;
      context.moveTo(x(first.timestamp) - offset, y(first.mean + multiplier * first.sd));
      trace(run, multiplier);
      if (offset) context.lineTo(x(first.timestamp) + offset, y(first.mean + multiplier * first.sd));
      context.strokeStyle = multiplier === 0 ? '#496d82' : Math.abs(multiplier) === 2 ? '#ad5842' : '#648c9a';
      context.lineWidth = multiplier === 0 ? 1.55 : 1;
      context.setLineDash(Math.abs(multiplier) === 2 ? [4, 4] : []);
      context.stroke();
    }
  }
  context.setLineDash([]);
}

export class TimeSeriesChart {
  constructor(canvas, tooltip, live) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.tooltip = tooltip;
    this.live = live;
    this.rows = [];
    this.activeIndex = -1;

    canvas.addEventListener('pointermove', event => {
      if (event.pointerType !== 'touch') this.inspectPointer(event);
    });
    canvas.addEventListener('pointerup', event => {
      if (event.pointerType === 'touch') this.inspectPointer(event);
    });
    canvas.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'touch') this.clear();
    });
    canvas.addEventListener('blur', () => this.clear());
    canvas.addEventListener('keydown', event => this.navigate(event));
    new ResizeObserver(() => this.draw()).observe(canvas.parentElement);
    document.fonts.ready.then(() => this.draw());
  }

  render(series, rows, range, analytical = false) {
    this.series = series;
    this.rows = rows;
    this.range = range;
    this.analytical = analytical;
    this.values = rows.filter(point => point.value !== null).map(point => point.value);
    if (analytical) {
      for (const point of rows) {
        if (point.z !== null) this.values.push(point.mean - 2 * point.sd, point.mean + 2 * point.sd);
      }
    }
    this.activeIndex = -1;
    this.layout = null;
    this.tooltip.hidden = true;
    this.live.textContent = '';
    this.canvas.setAttribute('aria-label', series.name + (analytical ? ' standard deviation chart' : ' time series chart'));
    this.draw();
  }

  clear() {
    if (this.activeIndex < 0) return;
    this.activeIndex = -1;
    this.tooltip.hidden = true;
    this.live.textContent = '';
    this.draw();
  }

  inspectPointer(event) {
    if (!this.layout || !this.values?.length) return;
    const offset = event.clientX - this.canvas.getBoundingClientRect().left;
    const {left, right, firstTime, lastTime} = this.layout;
    if (offset < left || offset > right) {
      this.clear();
      return;
    }
    const time = firstTime + (lastTime - firstTime) * (offset - left) / (right - left);
    this.inspect(pointNearest(this.rows, time));
  }

  navigate(event) {
    if (!this.layout || !this.values?.length) return;
    const last = this.rows.length - 1;
    const steps = {
      ArrowLeft: this.activeIndex < 0 ? last : this.activeIndex - 1,
      ArrowRight: this.activeIndex + 1,
      Home: 0,
      End: last,
    };
    if (!Object.hasOwn(steps, event.key)) return;
    event.preventDefault();
    this.inspect(Math.min(last, Math.max(0, steps[event.key])), true);
  }

  inspectDate(date) {
    const index = this.rows.findIndex(point => point.date === date);
    if (this.layout && index >= 0) this.inspect(index, true);
  }

  inspect(index, announce = false) {
    if (index === this.activeIndex && !announce) return;
    this.activeIndex = index;
    this.draw();
    const point = this.rows[index];
    const period = formatPeriod(point.period, this.series.frequency);
    const reading = point.value === null ? (this.analytical ? 'Value unavailable' : 'Missing value') :
      formatValue(point.value, this.series.unit, this.analytical ? 'reading' : 'table');
    const status = this.analytical
      ? (point.z === null ? point.reason : formatScore(point.z) + ' from prior mean · n = ' + point.n)
      : (point.value === null ? point.flag : STATUS_LABELS[point.status]);
    const heading = document.createElement('span');
    const value = document.createElement('strong');
    const detail = document.createElement('small');
    heading.textContent = period;
    value.textContent = reading;
    detail.textContent = status;
    detail.hidden = !status;
    this.tooltip.replaceChildren(heading, value, detail);
    this.tooltip.hidden = false;
    const {x, y, width, height, top} = this.layout;
    const tooltipWidth = this.tooltip.offsetWidth;
    const tooltipHeight = this.tooltip.offsetHeight;
    const position = x(point.timestamp);
    const pointY = point.value === null ? top : y(point.value);
    const left = position + tooltipWidth + 12 < width ? position + 8 : position - tooltipWidth - 8;
    this.tooltip.style.left = Math.max(0, left) + 'px';
    this.tooltip.style.top = Math.min(height - tooltipHeight, Math.max(0, pointY - tooltipHeight - 10)) + 'px';
    if (announce) this.live.textContent = [period, reading, status].filter(Boolean).join(', ');
  }

  draw() {
    if (!this.context || this.canvas.hidden || !this.values?.length) return;
    const {width, height} = this.canvas.getBoundingClientRect();
    if (width < 100 || height < 100) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth;
    if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight;

    const context = this.context;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.font = '12px "DM Sans", system-ui, sans-serif';
    context.textBaseline = 'middle';
    const ticks = yTicks(this.values);
    const tickLabels = ticks.map(tick => formatValue(tick, this.series.unit, 'axis'));
    const left = Math.max(42, Math.ceil(Math.max(...tickLabels.map(label => context.measureText(label).width))) + 13);
    const right = width - 12;
    const top = 12;
    const bottom = height - 32;
    const firstTime = Date.parse(this.range.start);
    const lastTime = Date.parse(this.range.end);
    const x = timestamp => firstTime === lastTime ? (left + right) / 2 :
      left + (timestamp - firstTime) / (lastTime - firstTime) * (right - left);
    const y = value => bottom - (value - ticks[0]) / (ticks.at(-1) - ticks[0]) * (bottom - top);
    this.layout = {left, right, top, bottom, x, y, firstTime, lastTime, width, height};

    const palette = getComputedStyle(this.canvas);
    const line = palette.getPropertyValue('--series').trim();
    const estimate = palette.getPropertyValue('--estimate').trim();
    context.fillStyle = palette.getPropertyValue('--muted').trim();
    context.textAlign = 'right';
    ticks.forEach((tick, index) => {
      const tickY = y(tick);
      context.beginPath();
      context.lineWidth = 1;
      context.strokeStyle = tick === 0 ? '#9eb2b4' : '#e0e8e8';
      context.moveTo(left, tickY);
      context.lineTo(right, tickY);
      context.stroke();
      context.fillText(tickLabels[index], left - 8, tickY);
    });

    const xticks = dateTicks(this.range.start, this.range.end, right - left);
    if (!xticks.length) {
      const point = this.rows.find(row => row.value !== null);
      xticks.push({timestamp: point.timestamp, label: formatPeriod(point.period, this.series.frequency)});
    }
    context.textAlign = 'center';
    for (const tick of xticks) {
      const tickX = x(tick.timestamp);
      const padding = context.measureText(tick.label).width / 2 + 2;
      context.fillText(tick.label, Math.min(width - padding, Math.max(padding, tickX)), bottom + 17);
    }

    context.lineCap = 'round';
    context.lineJoin = 'round';
    if (this.analytical) drawGuides(context, this.rows, this.series.frequency, x, y);
    let previous = null;
    for (const point of this.rows) {
      const contiguous = previous?.value != null && point.value !== null &&
        consecutive(previous, point, this.series.frequency);
      if (contiguous) {
        const estimated = isEstimate(previous.status) || isEstimate(point.status);
        context.beginPath();
        context.strokeStyle = estimated ? estimate : line;
        context.lineWidth = 2.15;
        context.setLineDash(estimated ? [5, 4] : []);
        context.moveTo(x(previous.timestamp), y(previous.value));
        context.lineTo(x(point.timestamp), y(point.value));
        context.stroke();
      }
      previous = point;
    }
    context.setLineDash([]);

    this.rows.forEach((point, index) => {
      if (point.value === null) return;
      const before = this.rows[index - 1];
      const after = this.rows[index + 1];
      const connected = (before?.value != null && consecutive(before, point, this.series.frequency)) ||
        (after?.value != null && consecutive(point, after, this.series.frequency));
      if (this.rows.length <= 50 || !connected || isEstimate(point.status)) {
        context.beginPath();
        context.fillStyle = isEstimate(point.status) ? estimate : line;
        context.arc(x(point.timestamp), y(point.value), connected ? 2.6 : 3.5, 0, 2 * Math.PI);
        context.fill();
      }
    });

    const active = this.rows[this.activeIndex];
    if (active) {
      const focus = x(active.timestamp);
      context.strokeStyle = '#607d81';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(focus, top);
      context.lineTo(focus, bottom);
      context.stroke();
      if (active.value !== null) {
        context.fillStyle = isEstimate(active.status) ? estimate : line;
        context.beginPath();
        context.arc(focus, y(active.value), 4.7, 0, 2 * Math.PI);
        context.fill();
      }
    }
  }
}
