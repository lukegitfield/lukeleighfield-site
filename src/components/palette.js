export const P = { c1: '#FFB753', c2: '#FFFF00', c3: '#0D75FF', ink: '#06004F',
  c1t2: '#FFE9CB', c1t: '#FFD498', c1s: '#DA9C52', c2t2: '#FFFFB2', c2t: '#FFFF66', c2s: '#DAD90C', c3t2: '#B6D6FF', c3t: '#6EACFF', c3s: '#0C63E5', c3s2: '#0B50C7', inkt2: '#DAD9E5', inkt: '#8F8CB0', inks: '#44407B',
  feet: '/img/3158011276013d83711bb27602b51c9d.svg', ll: '/img/cf15f1c2637f88e122436c2324745efd.svg' };
export const fmtDate = (iso, long = false) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: long ? 'long' : 'short', year: 'numeric', timeZone: 'UTC' });
