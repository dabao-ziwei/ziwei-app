// FILE: src/components/AddChartModal.tsx
import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { X, Loader2, Link as LinkIcon, Search, Clock, Star } from 'lucide-react'; 
import { loadClients, type Client } from '../db';
import { ZiWeiEngine } from '../logic/engine';
import { TagSelect } from './TagSelect'; 
import { ZHI } from '../logic/constants';
import { birthDatePreview, birthDateToSolar, birthYearToAd, GAN_ZHI_YEARS, getBirthGanZhi, getGanZhiYearCandidates, getLunarBirthMonths, getLunarBirthDayLabel, solarToBirthDate, type BirthCalendar, type BirthEra } from '../logic/birthDate';
import { ImageImportPanel } from './Exchange/ImageImportPanel';
import { BRANCHES, exchangeToEngine, validateExchange, type BirthExchange } from '../logic/exchange/model';
import { draftFromQR, type ImportDraft } from '../logic/exchange/textParser';

interface AddChartModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (client: any, action: AddChartSubmitAction) => Promise<void>;
  editData?: Client | null;
  loadExistingClients?: () => Promise<Client[]>;
  initialExchange?: BirthExchange;
}

export type AddChartSubmitAction = 'save' | 'save-and-open';

const CATEGORIES = ['我', '家人', '朋友', '客戶', '學員', 'VIP', '名人', '其他'];
const DEFAULT_RELATIONS = ['配偶', '情侶', '父親', '母親', '子女', '哥哥', '姐姐', '弟弟', '妹妹', '親戚', '朋友'];

// --- 時辰快捷選單對照表 ---
const SHI_CHEN_OPTIONS = [
  { label: '或選時辰', value: '' },
  { label: '早子 (00-01)', value: '00' },
  { label: '晚子 (23-00)', value: '23' },
  { label: '丑 (01-03)', value: '02' },
  { label: '寅 (03-05)', value: '04' },
  { label: '卯 (05-07)', value: '06' },
  { label: '辰 (07-09)', value: '08' },
  { label: '巳 (09-11)', value: '10' },
  { label: '午 (11-13)', value: '12' },
  { label: '未 (13-15)', value: '14' },
  { label: '申 (15-17)', value: '16' },
  { label: '酉 (17-19)', value: '18' },
  { label: '戌 (19-21)', value: '20' },
  { label: '亥 (21-23)', value: '22' }
];

const getShichenValue = (hh: string) => {
    if (!hh) return '';
    const h = parseInt(hh, 10);
    if (isNaN(h)) return '';
    if (h === 0) return '00';
    if (h === 23) return '23';
    if (h === 1 || h === 2) return '02';
    if (h === 3 || h === 4) return '04';
    if (h === 5 || h === 6) return '06';
    if (h === 7 || h === 8) return '08';
    if (h === 9 || h === 10) return '10';
    if (h === 11 || h === 12) return '12';
    if (h === 13 || h === 14) return '14';
    if (h === 15 || h === 16) return '16';
    if (h === 17 || h === 18) return '18';
    if (h === 19 || h === 20) return '20';
    if (h === 21 || h === 22) return '22';
    return '';
};

const formatFullDate = (c: Client) => {
    const min = c.birthMinute.toString().padStart(2, '0');
    const zhiIdx = Math.floor((c.birthHour + 1) / 2) % 12;
    let zhi = ZHI[zhiIdx];
    if (zhiIdx === 0 && c.birthHour === 23) zhi = '晚子';
    if (zhiIdx === 0 && c.birthHour === 0) zhi = '早子';
    
    return `${c.birthYear}/${c.birthMonth.toString().padStart(2, '0')}/${c.birthDay.toString().padStart(2, '0')} ${c.birthHour}:${min} (${zhi}時)`;
};

export const AddChartModal: React.FC<AddChartModalProps> = ({ isOpen, onClose, onSave, editData, initialExchange, loadExistingClients=loadClients }) => {
  const [gender, setGender] = useState<'男' | '女' | ''>('女');
  const [precision,setPrecision]=useState<'exact'|'hour'|'branch'>('exact');
  const [imported,setImported]=useState(false),[reviewed,setReviewed]=useState(false);
  const [isImportOpen,setIsImportOpen]=useState(false);
  const importButton=useRef<HTMLButtonElement>(null);
  const closeImport=()=>{setIsImportOpen(false);requestAnimationFrame(()=>importButton.current?.focus({preventScroll:true}));};
  const [timeBasis,setTimeBasis]=useState<BirthExchange['timeBasis']>('original');
  const [possibleDuplicates,setPossibleDuplicates]=useState<Client[]>([]);
  const [pendingSave,setPendingSave]=useState<AddChartSubmitAction|null>(null);
  const [name, setName] = useState('');
  
  const [year, setYear] = useState('');
  const [month, setMonth] = useState('');
  const [day, setDay] = useState('');
  const [hour, setHour] = useState('');
  const [minute, setMinute] = useState('');
  const [calendar, setCalendar] = useState<BirthCalendar>('solar');
  const [era, setEra] = useState<BirthEra>('ad');
  const [isLeapMonth, setIsLeapMonth] = useState(false);
  const [switchError, setSwitchError] = useState('');
  const [ganZhiText, setGanZhiText] = useState('');
  const dateInput = { year, month, day, calendar, era, leap: isLeapMonth };
  let lunarAdYear = 0;
  try { if (year) lunarAdYear = birthYearToAd(year, era); } catch { /* validation below */ }
  const ganZhiCandidates = getGanZhiYearCandidates(ganZhiText, Math.max(new Date().getFullYear(), lunarAdYear));
  const lunarMonths = calendar === 'lunar' && lunarAdYear ? getLunarBirthMonths(lunarAdYear) : [];
  const selectedLunarMonth = lunarMonths.find(item => item.value === (isLeapMonth ? -Number(month) : Number(month)));
  const completeDate = Boolean(year && month && day);
  let datePreview = '';
  let dateError = '';
  if (completeDate) {
    try { datePreview = birthDatePreview(dateInput); }
    catch (error) { dateError = (error as Error).message; }
  }

  const changeCalendar = (next: BirthCalendar) => {
    if (next === calendar) return;
    try {
      if (year || month || day) {
        if (!completeDate) throw new Error('請先填完年月日，再切換曆法');
        const converted = solarToBirthDate(birthDateToSolar(dateInput), next, era);
        setYear(converted.year); setMonth(converted.month); setDay(converted.day);
        setIsLeapMonth(converted.leap);
        if (next === 'lunar') setGanZhiText(getBirthGanZhi(birthYearToAd(converted.year, era)));
      } else { setIsLeapMonth(false); setGanZhiText(''); }
      setCalendar(next); setSwitchError('');
    } catch (error) { setSwitchError((error as Error).message); }
  };
  const changeEra = (next: BirthEra) => {
    if (next === era) return;
    try {
      if (year) {
        const converted = birthYearToAd(year, era) - (next === 'roc' ? 1911 : 0);
        if (converted < 1) throw new Error('此年份在民國元年之前，請使用西元年');
        setYear(String(converted));
      }
      setEra(next); setSwitchError('');
    } catch (error) { setSwitchError((error as Error).message); }
  };
  useEffect(() => { setSwitchError(''); }, [year, month, day, isLeapMonth]);
  
  const [category, setCategory] = useState('客戶');
  const [isFavorite, setIsFavorite] = useState(false); 
  const [submittingAction, setSubmittingAction] = useState<AddChartSubmitAction | null>(null);

  const [linkTarget, setLinkTarget] = useState<Client | null>(null);
  const [linkType, setLinkType] = useState('配偶');
  const [isSearchingLink, setIsSearchingLink] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [allClients, setAllClients] = useState<Client[]>([]);

  const yearRef = useRef<HTMLInputElement>(null);
  const monthRef = useRef<HTMLInputElement>(null);
  const dayRef = useRef<HTMLInputElement>(null);
  const hourRef = useRef<HTMLInputElement>(null);
  const minuteRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    if (isOpen) {
      setIsImportOpen(false);
      setImported(false);setReviewed(false);setTimeBasis('original');setPrecision('exact');setPossibleDuplicates([]);setPendingSave(null);
      setCalendar('solar'); setEra('ad'); setIsLeapMonth(false); setSwitchError('');
      setGanZhiText('');
      loadExistingClients().then(setAllClients);
      
      if (editData) {
        setName(editData.name);
        setGender(editData.gender);
        setYear(editData.birthYear.toString());
        setMonth(editData.birthMonth.toString().padStart(2, '0'));
        setDay(editData.birthDay.toString().padStart(2, '0'));
        setHour(editData.birthHour.toString().padStart(2, '0'));
        setMinute(editData.birthMinute.toString().padStart(2, '0'));
        if(editData.birthSource){
          try {const source=validateExchange(editData.birthSource);const t=source.time;
            const converted=exchangeToEngine(source);
            if(!Object.entries(converted).every(([k,v])=>editData[k as keyof Client]===v))throw new Error('原始資料不一致');
            setCalendar(source.date.calendar);setEra('ad');setYear(String(source.date.year));setMonth(String(source.date.month));setDay(String(source.date.day));setIsLeapMonth(source.date.leap);setName(editData.name==='匿名命例'&&source.name===null?'':editData.name);
            if(source.date.calendar==='lunar')setGanZhiText(getBirthGanZhi(source.date.year));
            setPrecision(t.kind==='branch'?'branch':t.minute===null?'hour':'exact');
            if(t.kind==='branch'||t.minute===null)setMinute('');
          }catch{setImported(true);setReviewed(false);setTimeBasis('unknown');setSwitchError('原始出生資訊需重新核對');}
        }
        setCategory(editData.type || '客戶');
        setIsFavorite(editData.is_favorite ?? false); 
      } else {
        setGender('女');
        setName('');
        setYear('');
        setMonth('');
        setDay('');
        setHour('');
        setMinute('');
        setCategory('客戶');
        setIsFavorite(false);
        setLinkTarget(null);
        setLinkType('配偶');
      }
      // Initialize before interaction; no delayed focus that can steal typed input.
      // Touch devices keep the keyboard closed until the user chooses a field.
      if (window.matchMedia('(pointer:fine)').matches) yearRef.current?.focus({preventScroll:true});
    }
  }, [isOpen, editData]);

  const handleDateInput = (
    e: React.ChangeEvent<HTMLInputElement>,
    setValue: (val: string) => void,
    maxLength: number,
    nextRef?: React.RefObject<HTMLInputElement>
  ) => {
    const val = e.target.value.replace(/\D/g, '');
    if (val.length > maxLength) return;
    setValue(val);
    if (val.length === maxLength && nextRef && nextRef.current) {
      nextRef.current.focus();
      nextRef.current.select();
    }
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    currentValue: string,
    prevRef?: React.RefObject<HTMLInputElement>
  ) => {
    if (e.key === 'Backspace' && currentValue === '' && prevRef && prevRef.current) {
      e.preventDefault();
      prevRef.current.focus();
    }
  };

  const handleShiChenChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
      const selectedValue = e.target.value;
      if (selectedValue !== '') {
          setHour(selectedValue);
          setMinute(precision==='exact'?'00':'');
      }
  };

  const handleImportDraft=(draft:ImportDraft,index:number)=>{
    setImported(true);setReviewed(false);setName(draft.name);setGender(draft.gender||'');setEra('ad');setTimeBasis(draft.timeBasis);
    const date=draft.dates[index];setCalendar(date?.calendar||'solar');setYear(date?.year?String(date.year):'');setMonth(date?String(date.month):'');setDay(date?String(date.day):'');setIsLeapMonth(date?.leap||false);setGanZhiText(date?.ganZhi||(date?.calendar==='lunar'&&date.year?getBirthGanZhi(date.year):''));
    const t=draft.time;setPrecision(t?.kind==='branch'?'branch':t?.minute===null?'hour':'exact');
    setHour(t?.kind==='clock'?String(t.hour):t?.kind==='branch'?(t.branch==='子'?(t.zi==='early'?'00':t.zi==='late'?'23':''):String(BRANCHES.indexOf(t.branch)*2)):'');
    setMinute(t?.kind==='clock'&&t.minute!==null?String(t.minute):'');
  };
  useLayoutEffect(() => {
    if (isOpen && !editData && initialExchange) handleImportDraft(draftFromQR(initialExchange), 0);
  }, [isOpen, editData, initialExchange]);
  const handleSubmit = async (action: AddChartSubmitAction, allowDuplicate=false) => {
    if (!gender || !year || !month || !day || !hour || (precision==='exact'&&!minute)) {
      alert("請填寫完整資訊");
      return;
    }

    setSubmittingAction(action);

    try {
      if(imported&&!reviewed)throw new Error('請先核對圖片與所有出生資料，勾選確認後再儲存');
      if(timeBasis!=='original')throw new Error('請先改填原始出生時間並確認，不可直接使用校正後時間');
      const source=validateExchange({format:'dabao.ziwei.birth',version:1,name:name.trim()||null,gender,
        date:{calendar,year:birthYearToAd(year,era),month:Number(month),day:Number(day),leap:isLeapMonth},
        time:precision==='branch'?{kind:'branch',branch:BRANCHES[Math.floor((Number(hour)+1)/2)%12],zi:Number(hour)===0?'early':Number(hour)===23?'late':null}:{kind:'clock',hour:Number(hour),minute:precision==='hour'?null:Number(minute)},timeBasis:'original'});
      const adapted=exchangeToEngine(source);
      const { year: birthYear, month: birthMonth, day: birthDay } = birthDateToSolar(dateInput);
      const birthHour = adapted.birthHour;
      const birthMinute = adapted.birthMinute;
      if (!/^\d+$/.test(hour) || (precision==='exact'&&!/^\d+$/.test(minute)) || birthHour < 0 || birthHour > 23 || birthMinute < 0 || birthMinute > 59) {
        throw new Error('時間請輸入 00–23 時、00–59 分');
      }

      const engine = new ZiWeiEngine(birthYear, birthMonth, birthDay, birthHour, birthMinute, gender);
      const chart = engine.getChartData();
      const mingPos = engine.getMingPos();
      const mingPalace = chart.palaces[mingPos];
      const majorStarNames = mingPalace.majorStars.map(s => s.name).join('') || '無主星';
      
      const clientData = {
        id: editData?.id,
        name: name.trim() || '匿名命例',
        gender,
        birthYear,
        birthMonth,
        birthDay,
        birthHour,
        birthMinute,
        birthSource:source,
        type: category as any,
        majorStars: majorStarNames,
        is_favorite: isFavorite 
      };

      const payload: any = { ...clientData };
      if(!editData&&!allowDuplicate){
        const ownClients=await loadExistingClients();
        const duplicates=ownClients.filter(c=>Object.entries(adapted).every(([k,v])=>c[k as keyof Client]===v));
        if(duplicates.length){setPossibleDuplicates(duplicates);setPendingSave(action);return;}
      }
      if (linkTarget) {
          payload.linkRequest = {
              targetId: linkTarget.id,
              type: linkType,
              targetGender: linkTarget.gender // [新增] 將目標性別帶過去供反向推算使用
          };
      }
      
      await onSave(payload, action);

      onClose();

    } catch (err: any) {
      console.error('Save Error:', err);
      alert(`發生錯誤：${err.message}`);
    } finally {
      setSubmittingAction(null);
    }
  };

  const filteredClients = allClients.filter(c => 
    c.name.includes(searchTerm) || c.birthYear.toString().includes(searchTerm)
  ).slice(0, 5);

  if (!isOpen) return null;

  return (
    <div data-pwa-editing="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div {...(isImportOpen?{inert:''}:{})} aria-hidden={isImportOpen||undefined} className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden relative animate-in fade-in zoom-in duration-200 flex flex-col max-h-[90dvh]">
        <div className="flex justify-between items-center p-4 border-b border-gray-100 shrink-0">
          <h2 className="text-lg font-bold text-gray-900">{editData ? '編輯命盤' : '新增命盤'}</h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-full transition-colors">
            <X size={20} className="text-gray-500" />
          </button>
        </div>
        
        <div className="p-6 space-y-6 overflow-y-auto min-h-0">
          {!editData&&initialExchange&&<p className="p-3 rounded-xl bg-blue-50 text-blue-700 text-sm" role="status">已從 QR Code 填入出生資料，請逐項核對後再儲存。尚未新增命盤。</p>}
          {possibleDuplicates.length>0&&<div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2" role="alert"><p className="text-sm font-bold">有相同出生條件的命例，不一定是同一人</p>{possibleDuplicates.slice(0,8).map(c=><div key={c.id} className="text-xs flex justify-between gap-2"><span>{c.name}／{c.gender}</span><button onClick={()=>{onClose();window.location.assign(`/chart/${encodeURIComponent(c.id)}`);}} className="underline text-blue-700">使用既有命例</button></div>)}<button className="text-sm p-2 rounded border border-amber-500" onClick={()=>{setPossibleDuplicates([]);if(pendingSave)void handleSubmit(pendingSave,true);}}>仍建立新命例（不合併或覆蓋）</button><button className="ml-2 text-sm underline" onClick={()=>setPossibleDuplicates([])}>返回核對</button></div>}
          <div className="space-y-2">
            <label className="text-xs font-bold text-gray-500 block">性別</label>
            <div className="flex gap-4">
              <button onClick={() => setGender('女')} className={`flex-1 py-2 rounded border transition-all ${gender === '女' ? 'border-pink-500 text-pink-600 bg-pink-50 font-bold ring-1 ring-pink-500' : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}>♀ 女</button>
              <button onClick={() => setGender('男')} className={`flex-1 py-2 rounded border transition-all ${gender === '男' ? 'border-blue-500 text-blue-600 bg-blue-50 font-bold ring-1 ring-blue-500' : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}>♂ 男</button>
            </div>
          </div>
          
          <div className="space-y-2">
            <label className="text-xs font-bold text-gray-500 block">姓名</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="輸入姓名" className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 outline-none transition-all" />
            <p className="text-xs text-slate-400">姓名可留白，會顯示為匿名命例。</p>
          </div>

          <div className="space-y-2 w-full">
            <label className="text-xs font-bold text-gray-500 block">出生日期與時間（24 小時制）</label>
            <label className="block text-xs text-slate-600">時間精確度 <select aria-label="出生時間精確度" className="border rounded p-1" value={precision} onChange={e=>{const p=e.target.value as typeof precision;setPrecision(p);if(p!=='exact')setMinute('');}}><option value="exact">知道時、分</option><option value="hour">只知道小時，分鐘未知</option><option value="branch">只知道十二時辰</option></select></label>
            {precision!=='exact'&&<p className="text-xs text-amber-800">{precision==='branch'?'請用時辰選單，子時須確認早子／晚子。':'分鐘請留白。'}僅以代表時間交給既有引擎暫算，原始資料仍保留「未知」，不冒充精確時分。</p>}
            {timeBasis!=='original'&&<label className="block text-xs text-red-700"><input type="checkbox" onChange={e=>{if(e.target.checked)setTimeBasis('original');}}/> 我已將下方時間改為原始出生時間（非真太陽時／校正後時間）</label>}
            <div className="flex flex-wrap gap-2">
              <div className="inline-flex rounded-lg bg-slate-100 p-1" role="group" aria-label="出生日期曆法">
                {([['solar', '國曆'], ['lunar', '農曆']] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={calendar === value} onClick={() => changeCalendar(value)} className={`px-3 py-1 text-sm rounded-md ${calendar === value ? 'bg-white text-blue-600 font-bold shadow-sm' : 'text-slate-500'}`}>{label}</button>
                ))}
              </div>
              {calendar === 'solar' && <div className="inline-flex rounded-lg bg-slate-100 p-1" role="group" aria-label="出生日期年號">
                {([['ad', '西元'], ['roc', '民國']] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={era === value} onClick={() => changeEra(value)} className={`px-3 py-1 text-sm rounded-md ${era === value ? 'bg-white text-blue-600 font-bold shadow-sm' : 'text-slate-500'}`}>{label}</button>
                ))}
              </div>}
            </div>
            {calendar === 'solar' && <p className="text-xs text-slate-500">國曆日期，年份請填{era === 'roc' ? '民國年（＋1911＝西元）' : '西元年'}</p>}
            {calendar === 'lunar' && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-slate-500">干支年
                    <input aria-label="農曆干支年" list="birth-gan-zhi-years" value={ganZhiText} placeholder="例如：丙午" onChange={e => { setGanZhiText(e.target.value); setYear(''); setMonth(''); setDay(''); setIsLeapMonth(false); }} className="mt-1 w-full px-2 py-2 border rounded text-sm text-gray-900" />
                    <datalist id="birth-gan-zhi-years">{GAN_ZHI_YEARS.map(value => <option key={value} value={value} />)}</datalist>
                  </label>
                  <label className="text-xs text-slate-500">確認對應年份
                    <select aria-label="干支對應年份" value={lunarAdYear || ''} disabled={!ganZhiCandidates.length} onChange={e => {
                      const selectedYear = Number(e.target.value);
                      const selectedEra = selectedYear && selectedYear <= 1911 ? 'ad' : era;
                      setEra(selectedEra);
                      setYear(selectedYear ? String(selectedYear - (selectedEra === 'roc' ? 1911 : 0)) : '');
                      if(!imported){setMonth('');setDay('');setIsLeapMonth(false);}
                      else if(selectedYear&&month&&day){try{birthDateToSolar({year:String(selectedYear),month,day,calendar:'lunar',era:'ad',leap:isLeapMonth});}catch{setMonth('');setDay('');setIsLeapMonth(false);setSwitchError('選定年份無此農曆日期，請重新選擇月日');}}
                    }} className="mt-1 w-full px-2 py-2 border rounded bg-white text-sm text-gray-900">
                      <option value="">請選年份</option>
                      {ganZhiCandidates.map(value => <option key={value} value={value}>{value} 年（{value > 1911 ? `民國 ${value - 1911}` : `民國前 ${1912 - value}`}）</option>)}
                    </select>
                  </label>
                </div>
                <p className="text-xs text-slate-400">干支每 60 年重複，請確認對應年份，系統不會自行猜測。</p>
                <div className="grid grid-cols-2 gap-2">
                  <select aria-label="農曆月份" disabled={!lunarAdYear} value={month ? String(isLeapMonth ? -Number(month) : Number(month)) : ''} onChange={e => {
                    const value = Number(e.target.value); setMonth(value ? String(Math.abs(value)).padStart(2, '0') : ''); setIsLeapMonth(value < 0); setDay('');
                  }} className="px-2 py-2 border rounded bg-white text-sm">
                    <option value="">請選月份</option>{lunarMonths.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
                  </select>
                  <select aria-label="農曆日期" disabled={!selectedLunarMonth} value={day ? String(Number(day)) : ''} onChange={e => setDay(e.target.value ? e.target.value.padStart(2, '0') : '')} className="px-2 py-2 border rounded bg-white text-sm">
                    <option value="">請選日期</option>{Array.from({ length: selectedLunarMonth?.days || 0 }, (_, i) => <option key={i + 1} value={i + 1}>{getLunarBirthDayLabel(i + 1)}</option>)}
                  </select>
                </div>
              </div>
            )}
            
            <div className="flex items-center gap-1 sm:gap-1.5 w-full">
              {calendar === 'solar' && <>
              <input ref={yearRef} aria-label="出生年份" type="text" inputMode="numeric" pattern="[0-9]*" value={year} onChange={(e) => handleDateInput(e, setYear, 4, era === 'ad' ? monthRef : undefined)} onKeyDown={(e) => handleKeyDown(e, year, undefined)} placeholder={era === 'roc' ? '民國年' : 'YYYY'} className="flex-[1.5] min-w-0 px-1 sm:px-2 py-2 text-center border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 outline-none text-sm" />
              <span className="text-gray-400 shrink-0">-</span>
              <input ref={monthRef} type="text" inputMode="numeric" pattern="[0-9]*" value={month} onChange={(e) => handleDateInput(e, setMonth, 2, dayRef)} onKeyDown={(e) => handleKeyDown(e, month, yearRef)} placeholder="MM" className="flex-1 min-w-0 px-1 sm:px-2 py-2 text-center border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 outline-none text-sm" />
              <span className="text-gray-400 shrink-0">-</span>
              <input ref={dayRef} type="text" inputMode="numeric" pattern="[0-9]*" value={day} onChange={(e) => handleDateInput(e, setDay, 2, hourRef)} onKeyDown={(e) => handleKeyDown(e, day, monthRef)} placeholder="DD" className="flex-1 min-w-0 px-1 sm:px-2 py-2 text-center border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 outline-none text-sm" />
              <span className="text-gray-300 shrink-0 mx-0.5">|</span></>}
              {calendar === 'lunar' && <span className="text-xs text-slate-500 shrink-0">時間</span>}
              <input ref={hourRef} aria-label="出生小時" readOnly={precision==='branch'} type="text" inputMode="numeric" pattern="[0-9]*" value={precision==='branch'?'':hour} onChange={(e) => handleDateInput(e, setHour, 2, minuteRef)} onKeyDown={(e) => handleKeyDown(e, hour, dayRef)} placeholder={precision==='branch'?'選時辰':'hh'} className="flex-1 min-w-0 px-1 sm:px-2 py-2 text-center border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 outline-none text-sm" />
              <span className="text-gray-400 shrink-0">:</span>
              <input ref={minuteRef} aria-label="出生分鐘" disabled={precision!=='exact'} type="text" inputMode="numeric" pattern="[0-9]*" value={minute} onChange={(e) => handleDateInput(e, setMinute, 2, undefined)} onKeyDown={(e) => handleKeyDown(e, minute, hourRef)} placeholder={precision==='exact'?'mm':'未知'} className="flex-1 min-w-0 px-1 sm:px-2 py-2 text-center border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 outline-none text-sm" />
              
              <div className="relative flex-[2.2] min-w-0 ml-1 shrink-0">
                <select 
                    value={getShichenValue(hour)}
                    onChange={handleShiChenChange}
                    className="w-full appearance-none bg-blue-50 border border-blue-200 text-blue-700 font-bold text-xs py-2 pl-1.5 pr-6 rounded focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer overflow-hidden text-ellipsis whitespace-nowrap"
                >
                    {SHI_CHEN_OPTIONS.map((opt, idx) => (
                        <option key={idx} value={opt.value} disabled={opt.value === ''} className="text-gray-700">
                            {opt.label}
                        </option>
                    ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-1.5 text-blue-500">
                    <Clock size={12} />
                </div>
              </div>
            </div>
            {datePreview && <p className="text-xs leading-relaxed text-blue-700 bg-blue-50 rounded-lg p-2" aria-live="polite">{datePreview}</p>}
            {(switchError || dateError) && <p className="text-xs text-red-600" role="alert">{switchError || dateError}</p>}
            {calendar === 'lunar' && <p className="text-xs text-slate-400">請填出生當天的農曆日期；晚子換日由排盤處理。時辰選單使用代表時間，知道時分可直接輸入。</p>}
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-gray-500 block">分類</label>
            <div className="flex flex-wrap gap-2 items-center">
              <button
                onClick={() => setIsFavorite(!isFavorite)}
                className={`px-3 py-1.5 rounded-full text-sm font-bold transition-all flex items-center gap-1 border ${
                  isFavorite 
                    ? 'bg-yellow-50 text-yellow-600 border-yellow-300 shadow-sm' 
                    : 'bg-white text-gray-400 border-gray-200 hover:text-yellow-500 hover:border-yellow-200'
                }`}
                title={isFavorite ? "移除最愛" : "加入最愛"}
              >
                <Star size={14} className={isFavorite ? "fill-current" : ""} /> 最愛
              </button>
              
              <div className="w-px h-4 bg-gray-200 mx-1"></div>
              
              {CATEGORIES.map(cat => (
                <button key={cat} onClick={() => setCategory(cat)} className={`px-4 py-1.5 rounded-full text-sm transition-all border ${category === cat ? 'bg-red-600 text-white border-red-600 shadow-md' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'}`}>{cat}</button>
              ))}
            </div>
          </div>

          {!editData && (
            <div className="space-y-2 pt-2 border-t border-gray-100">
                <div className="flex justify-between items-center">
                    <label className="text-xs font-bold text-blue-600 flex items-center gap-1">
                        <LinkIcon size={12}/> 快速建立關聯 (選填)
                    </label>
                    {linkTarget && (
                        <button onClick={() => setLinkTarget(null)} className="text-xs text-red-500 hover:underline">清除關聯</button>
                    )}
                </div>

                {!linkTarget ? (
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
                        <input 
                            type="text" 
                            placeholder="搜尋要關聯的對象..." 
                            className="w-full pl-8 pr-3 py-2 border border-blue-100 bg-blue-50/50 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all focus:bg-white"
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            onFocus={() => setIsSearchingLink(true)}
                        />
                        {isSearchingLink && searchTerm && (
                            <div className="absolute top-full left-0 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-20 max-h-32 overflow-y-auto">
                                {filteredClients.map(c => (
                                    <div 
                                        key={c.id} 
                                        onClick={() => { setLinkTarget(c); setIsSearchingLink(false); setSearchTerm(''); }}
                                        className="p-2 hover:bg-blue-50 cursor-pointer text-sm flex justify-between items-center"
                                    >
                                        <span className="font-medium text-gray-700">{c.name}</span>
                                        <span className="text-gray-400 text-xs">{formatFullDate(c)}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="bg-blue-50 p-3 rounded-lg border border-blue-200 space-y-2">
                        <div className="flex justify-between items-center text-sm">
                            <span className="text-gray-600">他是</span>
                            <span className="font-bold text-blue-800">{linkTarget.name}</span>
                            <span className="text-gray-600">的...</span>
                        </div>
                        <TagSelect 
                            options={DEFAULT_RELATIONS} 
                            value={linkType} 
                            onChange={setLinkType} 
                            allowCustom={false}
                        />
                    </div>
                )}
            </div>
          )}

        </div>
        {imported&&<label className="p-3 text-xs text-amber-900 bg-amber-50"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/> {initialExchange?'我已核對 QR Code 內容、性別、出生曆法、年月日及時間；所有儲存內容由我確認。':'我已核對原圖、性別、出生曆法、年月日及時間；所有儲存內容由我確認。'}</label>}
        <div data-testid="chart-save-actions" className={`p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-gray-50 gap-2 shrink-0 ${editData?'flex':'grid grid-cols-2 sm:grid-cols-[auto_auto_1fr_1fr]'}`}>
          <button onClick={onClose} disabled={submittingAction !== null} className="min-h-11 px-3 py-2.5 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors font-medium disabled:opacity-50">取消</button>
          {!editData&&<button ref={importButton} type="button" onClick={()=>setIsImportOpen(true)} disabled={submittingAction!==null} className="min-h-11 px-3 py-2.5 bg-white border border-blue-200 text-blue-700 rounded-lg font-medium whitespace-nowrap disabled:opacity-50">QR Code</button>}
          <button
            onClick={() => handleSubmit('save')}
            disabled={submittingAction !== null}
            className="flex-1 min-h-11 py-2.5 bg-white border border-blue-500 text-blue-600 rounded-lg hover:bg-blue-50 transition-colors font-bold flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
          >
            {submittingAction === 'save' ? <Loader2 className="animate-spin" size={20} /> : '儲存'}
          </button>
          <button
            onClick={() => handleSubmit('save-and-open')}
            disabled={submittingAction !== null}
            className="flex-1 min-h-11 py-2.5 bg-red-600 text-white rounded-lg hover:bg-red-700 shadow-lg shadow-red-200 transition-all font-bold flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {submittingAction === 'save-and-open' ? <Loader2 className="animate-spin" size={20} /> : '✓ 儲存並排盤'}
          </button>
        </div>
      </div>
      {isImportOpen&&!editData&&<ImageImportPanel onClose={closeImport} onDraft={(draft,index)=>{handleImportDraft(draft,index);closeImport();}}/>}
    </div>
  );
};
