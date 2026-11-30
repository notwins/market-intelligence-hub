(function (root) {
  'use strict';

  const url = 'https://the-risk-inside-the-jacket.winstonnggw.chatgpt.site/';
  const title = 'The risk inside the jacket';
  const riskReportUrl = 'https://notwins.github.io/market-intelligence-content/research/standalone-nvda-earnings-quality-risk-2026-11-30/index.html';
  const riskReportTitle = 'NVIDIA: the risk beneath the low P/E';

  function link(ticker) {
    if (ticker !== 'NVDA' && ticker !== 'NVDA US') return '';
    return `<p class="nvda-article-related"><a href="${url}">Read “${title}”</a> <small>Restricted ChatGPT Site</small></p><p class="nvda-article-related nvda-article-current"><a href="${riskReportUrl}">${riskReportTitle}</a><small>Deep research · <time datetime="2026-11-30">30 Nov 2026</time> · Full report</small></p>`;
  }

  root.NvdaArticle = { link };
})(typeof window !== 'undefined' ? window : globalThis);
