(() => {
  'use strict';

  const section = document.getElementById('how-it-works');
  if (!section || !window.AccumulatorModel) return;
  const example = section.querySelector('.gld-simple-example');
  const controls = example.querySelector('.gld-simple-switch');
  const outcome = example.querySelector('.gld-simple-outcome');
  const days = [...outcome.querySelectorAll('.gld-simple-days li')];
  const profit = outcome.querySelector('[data-guide-profit]');
  const detail = outcome.querySelector('[data-guide-detail]');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const prices = {
    steady: [100, 101, 99, 100, 100],
    rally: [102, 110, 111, 112, 112],
    fall: [100, 97, 94, 90, 85]
  };
  const quote = {months: 1, days: 5, minimum: 0, strike: 95, ko: 110, sizing: 'daily', dailyShares: 1};
  const startingPrice = 100;
  const funding = 475;
  const dollars = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0});
  const shareCounts = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five'];

  function fade(element, opacity, shift, duration) {
    if (motion.matches || typeof element.animate !== 'function') return;
    element.getAnimations().forEach(animation => animation.cancel());
    element.animate([{opacity, transform: `translateY(${shift}px)`}, {opacity: 1, transform: 'translateY(0)'}],
      {duration, easing: 'ease-out'});
  }

  function render(scenario) {
    const pricesForDays = prices[scenario];
    const result = AccumulatorModel.simulateDaily(quote, startingPrice, funding, pricesForDays);
    for (const [index, card] of days.entries()) {
      const number = index + 1;
      const isStop = number === result.koDay;
      const stopped = result.koDay > 0 && number > result.koDay;
      card.dataset.action = isStop ? 'stop' : stopped ? 'hold' : pricesForDays[index] < result.strike ? 'below' : 'buy';
      card.children[1].textContent = dollars.format(pricesForDays[index]);
      card.children[2].textContent = isStop ? 'Stop' : stopped ? 'No buy' : 'Buy 1';
    }
    const end = result.end;
    profit.textContent = (end.profit > 0 ? '+' : '') + dollars.format(end.profit);
    const share = end.shares === 1 ? 'share is' : 'shares are';
    const value = `${shareCounts[end.shares]} ${share} worth ${dollars.format(end.shareValue)} on day 5.`;
    detail.textContent = result.koDay
      ? `The deal stopped on day ${result.koDay}. ${value} You get ${dollars.format(end.refunded)} back.`
      : `${value} You paid ${dollars.format(end.spent)} for them.`;
    example.dataset.tone = scenario;
    for (const button of controls.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.scenario === scenario));
    }
    fade(outcome, .55, 3, 240);
  }

  controls.addEventListener('click', event => {
    const button = event.target.closest('button[data-scenario]');
    if (button && button.dataset.scenario !== example.dataset.tone) render(button.dataset.scenario);
  });
  controls.hidden = false;

  if ('IntersectionObserver' in window && !motion.matches) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      fade(section.querySelector('.gld-simple-intro'), .72, 8, 360);
    }, {threshold: .14});
    observer.observe(section.querySelector('.gld-simple-intro'));
  }
})();
