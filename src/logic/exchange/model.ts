import { birthDateToSolar } from '../birthDate';

export const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
export interface BirthExchange {
  format: 'dabao.ziwei.birth'; version: 1; name: string | null; gender: '男' | '女';
  date: { calendar: 'solar' | 'lunar'; year: number; month: number; day: number; leap: boolean };
  time: { kind: 'clock'; hour: number; minute: number | null } |
    { kind: 'branch'; branch: string; zi: 'early' | 'late' | null };
  timeBasis: 'original' | 'corrected' | 'unknown';
}
const keys = (x: unknown, allowed: string[]): Record<string, any> => {
  if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).some(k => !allowed.includes(k))) throw new Error('命例資料格式不正確或含不支援欄位');
  return x as Record<string, any>;
};
const integer = (n: unknown, min: number, max: number) => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
export function validateExchange(value: unknown): BirthExchange {
  const v = keys(value, ['format','version','name','gender','date','time','timeBasis']);
  if (v.format !== 'dabao.ziwei.birth') throw new Error('不是大寶命例 QR Code');
  if (v.version !== 1) throw new Error('不支援此命例版本，請更新軟體');
  if (!(v.name === null || (typeof v.name === 'string' && [...v.name].length <= 60 && !/[\u0000-\u001f\u007f]/.test(v.name)))) throw new Error('姓名格式不正確');
  if (!['男','女'].includes(v.gender)) throw new Error('請確認性別');
  const d = keys(v.date, ['calendar','year','month','day','leap']);
  if (!['solar','lunar'].includes(d.calendar) || !integer(d.year,1,9999) || !integer(d.month,1,12) || !integer(d.day,1,31) || typeof d.leap !== 'boolean' || (d.calendar === 'solar' && d.leap)) throw new Error('出生日期格式不正確');
  birthDateToSolar({year:String(d.year),month:String(d.month),day:String(d.day),calendar:d.calendar,era:'ad',leap:d.leap});
  const t = keys(v.time, ['kind','hour','minute','branch','zi']);
  if (t.kind === 'clock') {
    if (Object.keys(t).some(k => !['kind','hour','minute'].includes(k)) || !integer(t.hour,0,23) || !(t.minute === null || integer(t.minute,0,59))) throw new Error('出生時分格式不正確');
  } else if (t.kind === 'branch') {
    if (Object.keys(t).some(k => !['kind','branch','zi'].includes(k)) || typeof t.branch !== 'string' || t.branch.length !== 1 || !BRANCHES.includes(t.branch) || ![null,'early','late'].includes(t.zi) || (t.branch !== '子' && t.zi !== null)) throw new Error('出生時辰格式不正確');
  } else throw new Error('缺少出生時間');
  if (!['original','corrected','unknown'].includes(v.timeBasis)) throw new Error('請確認時間是否為原始出生時間');
  // Copy only schema fields; never propagate arbitrary properties/prototypes.
  return {format:'dabao.ziwei.birth',version:1,name:v.name?.trim() || null,gender:v.gender,
    date:{calendar:d.calendar,year:d.year,month:d.month,day:d.day,leap:d.leap},
    time:t.kind === 'clock' ? {kind:'clock',hour:t.hour,minute:t.minute} : {kind:'branch',branch:t.branch,zi:t.zi},timeBasis:v.timeBasis};
}
export function exchangeToEngine(value: BirthExchange) {
  const v = validateExchange(value);
  if (v.timeBasis !== 'original') throw new Error('請核對原始出生時間；不可直接將真太陽時或校正後時間再次排盤');
  if (v.time.kind === 'branch' && v.time.branch === '子' && v.time.zi === null) throw new Error('子時跨換日規則，請先確認是早子或晚子');
  const d = birthDateToSolar({...v.date,year:String(v.date.year),month:String(v.date.month),day:String(v.date.day),era:'ad'});
  const birthHour = v.time.kind === 'clock' ? v.time.hour : v.time.branch === '子' ? (v.time.zi === 'late' ? 23 : 0) : BRANCHES.indexOf(v.time.branch) * 2;
  // This zero is an explicit engine-only representative, never an inferred minute.
  const birthMinute = v.time.kind === 'clock' ? v.time.minute ?? 0 : 0;
  return {birthYear:d.year,birthMonth:d.month,birthDay:d.day,birthHour,birthMinute,gender:v.gender};
}
type SavedBirth = {name:string;gender:'男'|'女';birthYear:number;birthMonth:number;birthDay:number;birthHour:number;birthMinute:number;birthSource?:BirthExchange|null};
export function exchangeFromClient(c: SavedBirth, includeName = false): BirthExchange {
  let source: BirthExchange | undefined;
  try {
    if (c.birthSource) {
      const checked = validateExchange(c.birthSource), adapted = exchangeToEngine(checked);
      if (!Object.entries(adapted).every(([k,v]) => c[k as keyof SavedBirth] === v)) throw new Error('Stored source mismatch');
      source = checked;
    }
  } catch { throw new Error('原始出生資訊不合法，請先編輯命盤確認，不可分享推測時間'); }
  source ??= {format:'dabao.ziwei.birth',version:1,name:null,gender:c.gender,date:{calendar:'solar',year:c.birthYear,month:c.birthMonth,day:c.birthDay,leap:false},time:{kind:'clock',hour:c.birthHour,minute:c.birthMinute},timeBasis:'original'};
  return validateExchange({...source,name:includeName && c.name !== '匿名命例' ? c.name : null});
}
export function birthTimeLabel(source: BirthExchange) {
  const t = source.time;
  return t.kind === 'branch' ? `${t.branch === '子' ? (t.zi === 'early' ? '早子' : t.zi === 'late' ? '晚子' : '子') : t.branch}時（時分未知）` : `${String(t.hour).padStart(2,'0')}:${t.minute === null ? '??（分鐘未知）' : String(t.minute).padStart(2,'0')}`;
}
