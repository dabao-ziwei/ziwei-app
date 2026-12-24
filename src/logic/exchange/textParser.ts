import { birthDateToSolar, getGanZhiYearCandidates } from '../birthDate';
import type { BirthExchange } from './model';
export interface DateCandidate { calendar:'solar'|'lunar'; year:number|null; month:number; day:number; leap:boolean; ganZhi?:string; label:string }
export interface ImportDraft { name:string; gender:'男'|'女'|null; dates:DateCandidate[]; time:BirthExchange['time']|null; timeBasis:BirthExchange['timeBasis']; warnings:string[]; text:string; qr?:BirthExchange }
export const normalizeText = (text:string) => text.normalize('NFKC').replace(/[农历阴阳闰国时点钟称别]/g,c=>({'农':'農','历':'曆','阴':'陰','阳':'陽','闰':'閏','国':'國','时':'時','点':'點','钟':'鐘','称':'稱','别':'別'}[c]!)).replace(/\r/g,'').replace(/([\u3400-\u9fff])[ \t]+(?=[\u3400-\u9fff])/g,'$1');
export function chineseNumber(raw:string):number {
  if (/^\d+$/.test(raw)) return Number(raw);
  const s=raw.replace(/^初/,'').replace('冬','十一').replace(/[臘腊]/,'十二').replace('正','一').replace('廿','二十').replace('卅','三十');
  const digits='零一二三四五六七八九';
  if (/^[零〇一二三四五六七八九]+$/.test(s)) return Number([...s].map(c=>c==='〇'?0:digits.indexOf(c)).join(''));
  const m=/^([一二三]?)[十]([一二三四五六七八九]?)$/.exec(s);
  return m ? (m[1]?digits.indexOf(m[1]):1)*10+(m[2]?digits.indexOf(m[2]):0) : NaN;
}
export function parseBirthText(raw:string):ImportDraft {
  const text=normalizeText(raw).slice(0,50000);
  const result:ImportDraft={name:'',gender:null,dates:[],time:null,timeBasis:'original',warnings:[],text};
  const nameMatch=/(姓名|名字|名稱|命例|命主)\s*[:：][ \t]*([^\n:：]{1,80})/.exec(text);
  const name=nameMatch?.[2].split(/\s+(?=(?:性別|出生|生日|國曆|農曆))/)[0].trim();
  if(name&&[...name].length<=60 && !(nameMatch?.[1]==='命主'&&/^(紫微|天機|太陽|武曲|天同|廉貞|天府|太陰|貪狼|贪狼|巨門|天相|天梁|七殺|破軍)|身主/.test(name))) result.name=name;
  const genders=new Set<'男'|'女'>();
  if(/(?:性別\s*[:：]?\s*(?:男|男性)|[陰陽]男|乾[造命])|^\s*(?:男|男性)\s*$/m.test(text))genders.add('男');
  if(/(?:性別\s*[:：]?\s*(?:女|女性)|[陰陽]女|坤[造命])|^\s*(?:女|女性)\s*$/m.test(text))genders.add('女');
  if(genders.size===1)result.gender=[...genders][0];
  const times:{time:BirthExchange['time'];basis:BirthExchange['timeBasis']}[]=[];
  for(const line of text.split('\n')) {
    if(/(?:排盤日期|列印|打印|流年|大限|諮詢日期|製表|制表|當前時間)/.test(line) && !/(?:出生|生辰|國曆|公曆|農曆|生日)/.test(line))continue;
    const dateRegex=/([\d零〇一二三四五六七八九]{2,4}|[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])\s*(?:年|[/.\-])\s*(閏)?\s*([\d正冬臘腊一二三四五六七八九十]{1,3})\s*(?:月|[/.\-])\s*([\d初一二三四五六七八九十廿卅]{1,3})\s*日?(?![\dA-Za-z])/g;
    for(const match of line.matchAll(dateRegex)) {
      const before=line.slice(Math.max(0,match.index!-16),match.index);
      const lunar=/農曆|陰曆/.test(before), roc=/民國/.test(before), ganzhi=/^[甲乙丙丁戊己庚辛壬癸]/.test(match[1]);
      const year=ganzhi?null:chineseNumber(match[1])+(roc?1911:0);
      // Unlabelled 2-digit years are ambiguous; never assume ROC or 19xx.
      const ambiguousYear=!ganzhi&&!roc&&match[1].length<4;
      const candidate:DateCandidate={calendar:lunar?'lunar':'solar',year:ambiguousYear?null:year,month:chineseNumber(match[3]),day:chineseNumber(match[4]),leap:!!match[2],...(ganzhi?{ganZhi:match[1]}:{}),label:`${before.trim()} ${match[0]}`.trim()};
      if(!lunar && ganzhi)candidate.calendar='lunar';
      try {if(candidate.year!==null)birthDateToSolar({year:String(candidate.year),month:String(candidate.month),day:String(candidate.day),calendar:candidate.calendar,era:'ad',leap:candidate.leap});}
      catch {result.warnings.push(`日期需修正：${candidate.label}`);}
      if(!result.dates.some(d=>JSON.stringify({...d,label:''})===JSON.stringify({...candidate,label:''})))result.dates.push(candidate);
    }
    const basis=/真太陽|真太阳|校正|修正時間/.test(line)?'corrected' as const:'original' as const;
    const clock=/(上午|下午|晚上|中午|凌晨)?\s*(\d{1,2})\s*(?:[:：]|時|點)\s*(\d{1,2})?\s*分?(?![\dA-Za-z])/.exec(line);
    if(clock){let hour=Number(clock[2]);const ap=clock[1];if(ap){if(hour<1||hour>12){result.warnings.push('12 小時制時間需確認');continue;}hour%=12;if(/下午|晚上|中午/.test(ap))hour+=12;}
      const minute=clock[3]===undefined?null:Number(clock[3]);
      if(hour<=23&&(minute===null||minute<=59))times.push({time:{kind:'clock',hour,minute},basis});else result.warnings.push('時間需修正');
    } else {
      const branch=/(早子|晚子|[子丑寅卯辰巳午未申酉戌亥])\s*時/.exec(line);
      if(branch)times.push({time:{kind:'branch',branch:branch[1].slice(-1),zi:branch[1]==='早子'?'early':branch[1]==='晚子'?'late':null},basis});
    }
  }
  const original=times.filter(t=>t.basis==='original'), pool=original.length?original:times;
  const unique=[...new Map(pool.map(t=>[JSON.stringify(t),t])).values()];
  if(unique.length===1){result.time=unique[0].time;result.timeBasis=unique[0].basis;}else if(unique.length>1)result.warnings.push('有多組出生時間，請核對原始時間後手動填入');
  if(!result.gender)result.warnings.push('性別缺漏或有多個可能，請確認');
  if(!result.dates.length)result.warnings.push('未找到出生日期，請手動補充');
  if(result.dates.length>1)result.warnings.push('找到多組日期，請選擇出生日期，不要選流年或排盤日期');
  if(result.dates.some(d=>d.year===null))result.warnings.push('年份無法唯一確認；干支每 60 年重複，請選正確年份');
  if(!result.time)result.warnings.push('未找到唯一出生時間，請補充');
  if(result.timeBasis!=='original')result.warnings.push('目前只有校正後時間，請改填原始出生時間');
  if(result.time?.kind==='clock'&&result.time.minute===null)result.warnings.push('出生分鐘未知，不會視為已知的 00 分');
  return result;
}
export function draftFromQR(v:BirthExchange):ImportDraft {
  return {name:v.name||'',gender:v.gender,dates:[{...v.date,label:'QR Code 出生日期'}],time:v.time,timeBasis:v.timeBasis,warnings:[],text:'',qr:v};
}
export { getGanZhiYearCandidates };
