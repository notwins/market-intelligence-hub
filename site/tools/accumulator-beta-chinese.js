(() => {
  'use strict';

  const labels = new Map(Object.entries({
    'NVDA accumulator': '英伟达累计认购',
    'Pricing & capital': '定价与资金',
    'Manual SI / SN terms': '手动输入条款',
    'Client pricing & payoff sheet': '客户定价与回报',
    'Sell shares on delivery': '交割时卖出股份',
    'Choose strikes to compare': '选择行权价',
    'Price path, share purchases & P&L': '股价走势、购股与盈亏',
    'Price path & share purchases': '股价走势与购股',
    'Capital & share movements': '资金与股份变动',
    'Three scenarios to try': '三种情景',
    'NVIDIA at the stress price': '英伟达压力测试',
    'What earnings would support the test price?': '测试价所需盈利',
    'Notes, assumptions & sources': '说明、假设与来源',
    'NVDA Accumulator Game Plan': '累计认购策略',
    'Reports': '报告',
    'Strike': '行权价',
    'Knock-out': '敲出',
    'Capital needed': '所需资金',
    'NVIDIA’s three financial statements': '英伟达三大财务报表',
    'The three financial statements': '三大财务报表',
    'Income statement': '利润表',
    'Balance sheet': '资产负债表',
    'Cash flow statement': '现金流量表',
    'Cash flow statement and capital returns': '现金流量表与资本回报',
    'Revenue': '营业收入',
    'Gross profit': '毛利润',
    'Operating income': '营业利润',
    'Income tax': '所得税',
    'Net income': '净利润',
    'Diluted EPS': '稀释每股收益',
    'Diluted EPS · USD/share': '稀释每股收益',
    'Cash and equivalents': '现金及现金等价物',
    'Trade receivables': '应收账款',
    'Inventories': '存货',
    'Inventory': '存货',
    'Total assets': '总资产',
    'Total liabilities': '总负债',
    'Shareholders’ equity': '股东权益',
    'Shareholders equity': '股东权益',
    'Opening cash': '期初现金',
    'Closing cash': '期末现金',
    'Operating cash flow': '经营活动现金流',
    'Investing cash flow': '投资活动现金流',
    'Financing cash flow': '筹资活动现金流',
    'Capital expenditure': '资本支出',
    'Free cash flow': '自由现金流',
    'Share repurchases': '股份回购',
    'Dividends': '股息',
    'NVIDIA EQUITY REPORT': '英伟达股票研究',
    'NVIDIA at a glance': '英伟达概览',
    'Operating trajectory': '经营趋势',
    'Valuation and market expectations': '估值与市场预期',
    'Downside and sensitivity': '下行风险与敏感性',
    'What could change the case': '关键影响因素',
    'Three possible outcomes': '三种可能结果',
    'Three outcomes to compare': '三种结果比较',
    'Follow the money': '资金流向',
    'The price path': '股价走势',
    'Daily closes and deal levels': '每日收盘价与交易价位',
    'Current overview': '当前情景概览',
    'Where the payment goes': '资金用途',
    'Compare the terms and risks': '条款与风险比较',
    'Selected quote structures': '所选交易条款',
    'Test the downside': '下行压力测试',
    'NVIDIA at the test price': '英伟达测试价估值',
    'STARTING PRICE': '起始股价',
    'DAILY KNOCK-OUT': '每日敲出',
    'CASH UPFRONT': '预付资金',
    'Risk to capital': '本金风险',
    'Four listed companies': '四家上市公司',
    'Financial scoreboard': '财务指标比较',
    'Peer prices and positioning': '同行股价与定位',
    'Where competition comes from': '竞争来源',
    'Signals to monitor': '关注指标'
  }));

  function markup(value) {
    const chinese = labels.get(value);
    return chinese ? ` <span lang="zh-Hans" class="accumulator-zh">${chinese}</span>` : '';
  }

  for (const heading of document.querySelectorAll('h2, #manual-title, #clientSheetTitle, #delivery-sales-title')) {
    const value = heading.textContent.trim().replace(/\s+/g, ' ');
    const translation = markup(value);
    if (translation) heading.insertAdjacentHTML('beforeend', translation);
  }

  // Keep the bundled Noto Sans SC subset in sync with the bilingual labels.
  const fontName = 'AccumulatorChinese';
  const fontFile = 'nvda-accumulator-chinese.ttf';
  const fontUrl = new URL('../assets/nvda-report/' + fontFile, document.currentScript.src);
  let fontData;

  async function pdfWriter(doc) {
    fontData ??= fetch(fontUrl).then(async response => {
      if (!response.ok) throw new Error('Chinese PDF font unavailable');
      const bytes = new Uint8Array(await response.arrayBuffer());
      return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
    }).catch(() => {
      fontData = undefined;
      throw new Error('The Chinese PDF font could not load. Try downloading again.');
    });
    doc.addFileToVFS(fontFile, await fontData);
    doc.addFont(fontFile, fontName, 'normal');

    return (english, x, y, {size, span, align = 'left', chinese}) => {
      const translation = chinese ?? labels.get(english);
      if (!translation) return false;
      const latin = doc.getFont();
      const englishWidth = doc.getTextWidth(english);
      const gap = doc.getTextWidth('  ');
      const chineseSize = size * .83;
      doc.setFont(fontName, 'normal');
      doc.setFontSize(chineseSize);
      const totalWidth = englishWidth + gap + doc.getTextWidth(translation);
      const scale = span ? Math.min(1, span / totalWidth) : 1;
      const start = x - totalWidth * scale * (align === 'right' ? 1 : align === 'center' ? .5 : 0);
      doc.setFont(latin.fontName, latin.fontStyle);
      doc.setFontSize(size * scale);
      doc.text(english, start, y);
      doc.setFont(fontName, 'normal');
      doc.setFontSize(chineseSize * scale);
      doc.text(translation, start + (englishWidth + gap) * scale, y);
      doc.setFont(latin.fontName, latin.fontStyle);
      doc.setFontSize(size * scale);
      return true;
    };
  }

  window.AccumulatorBetaChinese = {markup, pdfWriter};
})();
