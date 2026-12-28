// Reference dates use the mainland trading day regardless of the viewer's time zone.
export const beijingDay = (now = Date.now()) => new Date(now + 8 * 3600000).toISOString().slice(0, 10);

export const providers = {
  cfets: {
    name: '中国外汇交易中心', label: '人民币中间价',
    url: 'https://www.chinamoney.com.cn/chinese/bkccpr/',
    data: 'https://www.chinamoney.com.cn/r/cms/www/chinamoney/data/fx/ccpr.json',
  },
  ecb: {
    name: '欧洲央行', label: '欧洲央行参考价',
    url: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html',
    data: 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml',
  },
};

export function reference(provider, date, rate, day) {
  if (typeof provider !== 'string' || !Object.hasOwn(providers, provider) ||
    typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date) || date > day ||
    !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date ||
    !Number.isFinite(rate) || rate <= 1 || rate >= 50) throw new Error('汇率或参考日期异常');
  return {date, rate, provider, url: providers[provider].url};
}

// Different calendars can give different publication dates. Never move backwards,
// and prefer the direct USD/CNY fixing over an ECB cross-rate for the same day.
export function latestRate(previous, incoming) {
  if (!incoming) return previous;
  if (!previous || incoming.date > previous.date) return incoming;
  if (incoming.date < previous.date || previous.provider === 'cfets' && incoming.provider !== 'cfets') return previous;
  return incoming;
}

export const rateDue = (quote, day) => quote.date < day || quote.provider !== 'cfets';

export async function fetchReference(read, day) {
  let primary;
  try {
    primary = await read('cfets');
    if (primary.date === day) return primary;
  } catch {
    // The two feeds are independent. Keep a valid earlier fixing if the backup also fails.
  }
  try {
    return latestRate(primary, await read('ecb'));
  } catch (error) {
    if (primary) return primary;
    throw error;
  }
}
