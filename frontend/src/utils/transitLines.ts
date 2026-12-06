import type { Station } from '../types/commute';

export type TransitLineKey =
  | 'BTS_SUK'
  | 'BTS_SIL'
  | 'BTS_GOLD'
  | 'SRT_DR'
  | 'SRT_LR'
  | 'MRT_BL'
  | 'MRT_PP'
  | 'MRT_YL'
  | 'MRT_PK'
  | 'ARL';

export interface TransitLineMeta {
  key: TransitLineKey;
  shortLabelTH: string;
  nameTH: string;
  nameEN: string;
  systemTypeTH: string;
  operatorNameTH: string;
  terminalsTH: string;
  fareRangeTH: string;
  operatingHours: string;
  interchangesTH: string[];
  color: string;
  glowColor: string;
  textOnColor: string;
  keywords: string[];
}

export const TRANSIT_LINES: TransitLineMeta[] = [
  {
    key: 'BTS_SUK',
    shortLabelTH: 'เขียวอ่อน',
    nameTH: 'BTS สายสีเขียวอ่อน (สุขุมวิท)',
    nameEN: 'Sukhumvit Line',
    systemTypeTH: 'รถไฟฟ้ายกระดับ (Heavy Rail)',
    operatorNameTH: 'BTS Skytrain',
    terminalsTH: 'คูคต (N24) ⇄ เคหะฯ (E23)',
    fareRangeTH: '฿15–฿62',
    operatingHours: '05:15–24:00',
    interchangesTH: ['วัดพระศรีมหาธาตุ', 'ห้าแยกลาดพร้าว', 'หมอชิต', 'พญาไท', 'สยาม', 'อโศก', 'สำโรง'],
    color: '#6BBF2A',
    glowColor: '#A3E635',
    textOnColor: '#FFFFFF',
    keywords: ['เขียว', 'เขียวอ่อน', 'สีเขียว', 'สุขุมวิท', 'bts', 'green', 'light green', 'sukhumvit'],
  },
  {
    key: 'BTS_SIL',
    shortLabelTH: 'เขียวเข้ม',
    nameTH: 'BTS สายสีเขียวเข้ม (สีลม)',
    nameEN: 'Silom Line',
    systemTypeTH: 'รถไฟฟ้ายกระดับ (Heavy Rail)',
    operatorNameTH: 'BTS Skytrain',
    terminalsTH: 'สนามกีฬาแห่งชาติ (W1) ⇄ บางหว้า (S12)',
    fareRangeTH: '฿15–฿62',
    operatingHours: '05:30–24:00',
    interchangesTH: ['สยาม', 'ศาลาแดง (MRT สีลม)', 'กรุงธนบุรี (สายสีทอง)', 'บางหว้า (MRT น้ำเงิน)'],
    color: '#007A53',
    glowColor: '#10B981',
    textOnColor: '#FFFFFF',
    keywords: ['เขียว', 'เขียวเข้ม', 'สีเขียว', 'สีลม', 'bts', 'green', 'dark green', 'silom'],
  },
  {
    key: 'BTS_GOLD',
    shortLabelTH: 'ทอง',
    nameTH: 'BTS สายสีทอง',
    nameEN: 'Gold Line',
    systemTypeTH: 'รถไฟฟ้าระบบนำทางอัตโนมัติ (APM)',
    operatorNameTH: 'BTS Gold Line',
    terminalsTH: 'กรุงธนบุรี (G1) ⇄ คลองสาน (G3)',
    fareRangeTH: '฿16 ตลอดสาย',
    operatingHours: '06:00–24:00',
    interchangesTH: ['กรุงธนบุรี (BTS สีลม)'],
    color: '#C69214',
    glowColor: '#F59E0B',
    textOnColor: '#FFFFFF',
    keywords: ['ทอง', 'สีทอง', 'ไอคอนสยาม', 'bts', 'gold', 'iconsiam'],
  },
  {
    key: 'SRT_DR',
    shortLabelTH: 'แดงเข้ม',
    nameTH: 'SRT สายสีแดงเข้ม (รังสิต)',
    nameEN: 'Krung Thep Aphiwat – Rangsit',
    systemTypeTH: 'รถไฟฟ้าชานเมือง (Commuter Rail)',
    operatorNameTH: 'SRT Red Line',
    terminalsTH: 'กรุงเทพอภิวัฒน์ (RN01) ⇄ รังสิต (RN10)',
    fareRangeTH: '฿12–฿42',
    operatingHours: '05:00–24:00',
    interchangesTH: ['กรุงเทพอภิวัฒน์ (MRT บางซื่อ / แดงอ่อน)', 'หลักสี่ (MRT ชมพู)'],
    color: '#B91C1C',
    glowColor: '#EF4444',
    textOnColor: '#FFFFFF',
    keywords: ['แดง', 'แดงเข้ม', 'สีแดง', 'สายสีแดง', 'srt', 'red', 'dark red', 'รังสิต'],
  },
  {
    key: 'SRT_LR',
    shortLabelTH: 'แดงอ่อน',
    nameTH: 'SRT สายสีแดงอ่อน (ตลิ่งชัน)',
    nameEN: 'Krung Thep Aphiwat – Taling Chan',
    systemTypeTH: 'รถไฟฟ้าชานเมือง (Commuter Rail)',
    operatorNameTH: 'SRT Red Line',
    terminalsTH: 'กรุงเทพอภิวัฒน์ (RN01) ⇄ ตลิ่งชัน (RW06)',
    fareRangeTH: '฿12–฿42',
    operatingHours: '05:00–24:00',
    interchangesTH: ['กรุงเทพอภิวัฒน์ (แดงเข้ม / MRT บางซื่อ)', 'บางซ่อน (MRT ม่วง)'],
    color: '#EF4444',
    glowColor: '#FCA5A5',
    textOnColor: '#FFFFFF',
    keywords: ['แดง', 'แดงอ่อน', 'สีแดง', 'สายสีแดง', 'srt', 'red', 'light red', 'ตลิ่งชัน'],
  },
  {
    key: 'MRT_BL',
    shortLabelTH: 'น้ำเงิน',
    nameTH: 'MRT สายสีน้ำเงิน',
    nameEN: 'Blue Line',
    systemTypeTH: 'รถไฟฟ้าใต้ดินและยกระดับ (Loop)',
    operatorNameTH: 'MRT BEM',
    terminalsTH: 'ท่าพระ (BL01) ⇄ หลักสอง (BL38)',
    fareRangeTH: '฿17–฿45',
    operatingHours: '06:00–24:00',
    interchangesTH: ['เตาปูน', 'บางซื่อ', 'สวนจตุจักร', 'ลาดพร้าว', 'เพชรบุรี', 'สุขุมวิท', 'สีลม', 'บางหว้า'],
    color: '#1D4ED8',
    glowColor: '#60A5FA',
    textOnColor: '#FFFFFF',
    keywords: ['น้ำเงิน', 'สีน้ำเงิน', 'mrt', 'blue'],
  },
  {
    key: 'MRT_PP',
    shortLabelTH: 'ม่วง',
    nameTH: 'MRT สายสีม่วง',
    nameEN: 'Purple Line',
    systemTypeTH: 'รถไฟฟ้ายกระดับ (Heavy Rail)',
    operatorNameTH: 'MRT BEM',
    terminalsTH: 'คลองบางไผ่ (PP01) ⇄ เตาปูน (BL10)',
    fareRangeTH: '฿17–฿45',
    operatingHours: '05:30–24:00',
    interchangesTH: ['ศูนย์ราชการนนทบุรี (MRT ชมพู)', 'บางซ่อน (SRT แดงอ่อน)', 'เตาปูน (MRT น้ำเงิน)'],
    color: '#7E22CE',
    glowColor: '#C084FC',
    textOnColor: '#FFFFFF',
    keywords: ['ม่วง', 'สีม่วง', 'mrt', 'purple'],
  },
  {
    key: 'MRT_YL',
    shortLabelTH: 'เหลือง',
    nameTH: 'MRT สายสีเหลือง',
    nameEN: 'Yellow Line',
    systemTypeTH: 'รถไฟฟ้ารางเดี่ยว (Monorail)',
    operatorNameTH: 'MRT Yellow Line',
    terminalsTH: 'ลาดพร้าว (YL01) ⇄ สำโรง (YL23)',
    fareRangeTH: '฿15–฿45',
    operatingHours: '06:00–24:00',
    interchangesTH: ['ลาดพร้าว (MRT น้ำเงิน)', 'หัวหมาก (ARL)', 'สำโรง (BTS สุขุมวิท)'],
    color: '#D9A006',
    glowColor: '#FACC15',
    textOnColor: '#1E293B',
    keywords: ['เหลือง', 'สีเหลือง', 'mrt', 'yellow'],
  },
  {
    key: 'MRT_PK',
    shortLabelTH: 'ชมพู',
    nameTH: 'MRT สายสีชมพู (+ อิมแพ็ค)',
    nameEN: 'Pink Line',
    systemTypeTH: 'รถไฟฟ้ารางเดี่ยว (Monorail)',
    operatorNameTH: 'MRT Pink Line',
    terminalsTH: 'ศูนย์ราชการนนทบุรี (PK01) ⇄ มีนบุรี (PK30) + อิมแพ็ค',
    fareRangeTH: '฿15–฿45',
    operatingHours: '06:00–24:00',
    interchangesTH: ['ศูนย์ราชการนนทบุรี (MRT ม่วง)', 'หลักสี่ (SRT แดงเข้ม)', 'วัดพระศรีมหาธาตุ (BTS สุขุมวิท)'],
    color: '#EC4899',
    glowColor: '#F472B6',
    textOnColor: '#FFFFFF',
    keywords: ['ชมพู', 'สีชมพู', 'อิมแพ็ค', 'เมืองทอง', 'mrt', 'pink'],
  },
  {
    key: 'ARL',
    shortLabelTH: 'ARL',
    nameTH: 'แอร์พอร์ต เรล ลิงก์ (ARL)',
    nameEN: 'Airport Rail Link',
    systemTypeTH: 'รถไฟฟ้าเชื่อมสนามบิน',
    operatorNameTH: 'SRTET Airport Rail Link',
    terminalsTH: 'พญาไท (A8) ⇄ สุวรรณภูมิ (A1)',
    fareRangeTH: '฿15–฿45',
    operatingHours: '05:30–24:00',
    interchangesTH: ['พญาไท (BTS สุขุมวิท)', 'มักกะสัน (MRT เพชรบุรี)', 'หัวหมาก (MRT เหลือง)'],
    color: '#881337',
    glowColor: '#E11D48',
    textOnColor: '#FFFFFF',
    keywords: ['arl', 'แอร์พอร์ต', 'สุวรรณภูมิ', 'airport', 'link'],
  },
];

export const TRANSIT_LINE_MAP: Record<TransitLineKey, TransitLineMeta> = TRANSIT_LINES.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<TransitLineKey, TransitLineMeta>
);

/** Normalizes branch line codes (e.g. MRT_PK_MTT -> MRT_PK) into canonical UI line keys. */
export function normalizeLineKey(lineCode: string | undefined | null): TransitLineKey {
  if (!lineCode) return 'BTS_SUK';
  if (lineCode === 'MRT_PK_MTT') return 'MRT_PK';
  if (lineCode in TRANSIT_LINE_MAP) return lineCode as TransitLineKey;
  return 'BTS_SUK';
}

export function getLineMeta(lineCode: string | undefined | null): TransitLineMeta {
  return TRANSIT_LINE_MAP[normalizeLineKey(lineCode)];
}

export function getLineColor(lineCode: string | undefined | null): string {
  return getLineMeta(lineCode).color;
}

/** Extracts compact code from station ID (e.g. BTS_E4 -> E4, MRT_BL22 -> BL22, SRT_RN10 -> RN10). */
export function getStationShortCode(stationId: string): string {
  const idx = stationId.lastIndexOf('_');
  return idx >= 0 ? stationId.slice(idx + 1) : stationId;
}

/** Resolves the canonical rail line_code for a step between two stations along a route. */
export function resolveRouteSegmentLineKey(fromSt: Station, toSt: Station): TransitLineKey {
  if (fromSt.line_code === toSt.line_code) {
    return normalizeLineKey(fromSt.line_code);
  }
  const hubs = new Set(['BTS_CEN', 'MRT_BL10', 'MRT_PK10', 'SRT_RN01']);
  if (hubs.has(fromSt.id)) {
    return normalizeLineKey(toSt.line_code);
  }
  if (hubs.has(toSt.id)) {
    return normalizeLineKey(fromSt.line_code);
  }
  return normalizeLineKey(fromSt.line_code);
}

/** Orders stations sequentially along a rail line (e.g. N24..N1..CEN..E1..E23, W1..CEN..S1..S12). */
export function sortStationsAlongLine(stations: Station[], lineKey: TransitLineKey): Station[] {
  const rank = (st: Station): number => {
    const code = getStationShortCode(st.id);
    if (lineKey === 'BTS_SUK') {
      if (code === 'CEN') return 100;
      const m = /^([NE])(\d+)$/.exec(code);
      if (m) return m[1] === 'N' ? 100 - Number(m[2]) : 100 + Number(m[2]);
    }
    if (lineKey === 'BTS_SIL') {
      if (code === 'W1') return 0;
      if (code === 'CEN') return 1;
      const m = /^S(\d+)$/.exec(code);
      if (m) return 10 + Number(m[1]);
    }
    if (lineKey === 'ARL') {
      const m = /^A(\d+)$/.exec(code);
      if (m) return 10 - Number(m[1]); // A8 Phaya Thai -> A1 Suvarnabhumi
    }
    if (lineKey === 'MRT_PK') {
      const m1 = /^PK(\d+)$/.exec(code);
      if (m1) return Number(m1[1]);
      const m2 = /^MT(\d+)$/.exec(code);
      if (m2) return 100 + Number(m2[1]);
    }
    const numMatch = /(\d+)$/.exec(code);
    return numMatch ? Number(numMatch[1]) : 999;
  };

  return [...stations].sort((a, b) => rank(a) - rank(b));
}

/** Instant client-side search across all 192 rail stations by Thai/EN name, code, or line color. */
export function searchStations(
  stations: Station[],
  rawQuery: string,
  filterLineKey?: TransitLineKey | null,
  limit = 12
): Station[] {
  const q = rawQuery.trim().toLowerCase();
  const base = filterLineKey
    ? stations.filter((s) => normalizeLineKey(s.line_code) === filterLineKey)
    : stations;

  if (!q) {
    return base.slice(0, limit);
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored: { station: Station; score: number }[] = [];

  for (const s of base) {
    const code = getStationShortCode(s.id).toLowerCase();
    const th = s.name_th.toLowerCase();
    const en = s.name_en.toLowerCase();
    const meta = getLineMeta(s.line_code);
    const searchable = [
      code,
      s.id.toLowerCase(),
      th,
      en,
      meta.shortLabelTH.toLowerCase(),
      meta.nameTH.toLowerCase(),
      meta.nameEN.toLowerCase(),
      ...meta.keywords,
    ].join(' ');

    if (!tokens.every((t) => searchable.includes(t))) {
      continue;
    }

    let score = 10;
    if (code === q || th === q || en === q) {
      score = 100;
    } else if (th.startsWith(q) || en.startsWith(q) || code.startsWith(q)) {
      score = 80;
    } else if (th.includes(q) || en.includes(q)) {
      score = 60;
    } else if (tokens.some((t) => th.includes(t) || en.includes(t) || code === t)) {
      score = 45;
    } else {
      score = 25;
    }

    scored.push({ station: s, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.station.id.localeCompare(b.station.id);
  });

  return scored.slice(0, limit).map((x) => x.station);
}
