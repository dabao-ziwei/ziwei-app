// FILE: src/db.ts
import { supabase } from './supabase'; 
import { validateExchange, exchangeToEngine, type BirthExchange } from './logic/exchange/model';
export { supabase };

import type { UserFeatures } from './logic/permissions';
import { getRoleQuotaDefaults, isOwner } from './logic/permissions';
import type { YearAdviceRule } from './logic/types';
import type { PointPack, PointsLedger, PointTransaction, FeatureConfig } from './types/store';
import type { ScheduleException, Reservation, ServiceType, BookingSettings, RecurringBlock } from './types/booking';

export const SUPER_VIEW_EMAIL = 'stephenwu.0926@gmail.com';
const FALLBACK_COST = 50; 

// --- Helper Functions ---
export const checkIsSuperAdmin = (email: string | undefined | null) => {
    return email?.trim().toLowerCase() === SUPER_VIEW_EMAIL;
};

// [新增] 反向關係計算機 (極簡穩健版)
export const getInverseRelationType = (type: string, clientGender: '男'|'女'): string => {
    const t = type.trim();
    if (['父親', '母親', '爸爸', '媽媽', '父', '母'].includes(t)) return '子女';
    if (['子女', '兒子', '女兒'].includes(t)) return clientGender === '男' ? '父親' : '母親';
    if (['哥哥', '姐姐', '弟弟', '妹妹', '兄', '姐', '弟', '妹'].includes(t)) return '手足';
    return t; // 包含配偶、朋友、親戚、以及所有自訂關係，一律鏡像對等
};

// --- Interfaces ---
export interface UserProfile {
  id: string;
  email: string;
  role: 'admin' | 'student' | 'general' | 'competitor'; 
  maxCharts: number;
  maxEditsPerChart: number;
  isBanned: boolean;
  can_use_divination: boolean;
  accessExpiry?: string; 
  feature_flags?: UserFeatures; 
  activeCount?: number;
  deletedCount?: number;
  joinDate?: string;
  points_balance: number;
  has_claimed_welcome_gift?: boolean;
}

export interface Client {
  id: string;
  user_id?: string;
  name: string;
  gender: '男' | '女';
  birthYear: number;
  birthMonth: number;
  birthDay: number;
  birthHour: number;
  birthMinute: number;
  birthSource?: BirthExchange | null;
  created_at?: string;
  type?: string; 
  majorStars?: string;
  editCount?: number;
  creatorEmail?: string;
  creatorRole?: UserProfile['role'];
  is_deleted?: boolean;
  is_favorite?: boolean;
}

export interface Relationship {
  id: string;
  from_client_id: string;
  to_client_id: string;
  relation_type: string;
  related_client?: Client;
  from_client?: Client;
  to_client?: Client;
  is_reverse?: boolean;
  is_inferred?: boolean;
  inferred_from?: string;
}

// --- User & Profile ---
export const getMyProfile = async (): Promise<UserProfile | null> => {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (error || !data) return null;
  return {
    id: data.id, email: data.email, role: data.role, maxCharts: data.max_charts ?? getRoleQuotaDefaults(data.role).maxCharts,
    maxEditsPerChart: data.max_edits_per_chart ?? getRoleQuotaDefaults(data.role).maxEditsPerChart, isBanned: data.is_banned || false,
    can_use_divination: data.can_use_divination ?? true, accessExpiry: data.access_expiry,
    feature_flags: data.feature_flags, activeCount: 0, points_balance: data.points_balance || 0,
    has_claimed_welcome_gift: data.has_claimed_welcome_gift
  };
};

export const getAllProfilesWithStats = async (): Promise<UserProfile[]> => {
  const { data: profiles, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false });
  if (error || !profiles) return [];
  const { data: clients, error: clientError } = await supabase.from('clients').select('user_id').eq('is_deleted', false);
  if (clientError) {
      return profiles.map((p: any) => ({
        id: p.id, email: p.email, role: p.role, maxCharts: p.max_charts ?? getRoleQuotaDefaults(p.role).maxCharts, maxEditsPerChart: p.max_edits_per_chart ?? getRoleQuotaDefaults(p.role).maxEditsPerChart,
        isBanned: p.is_banned, can_use_divination: p.can_use_divination ?? true, accessExpiry: p.access_expiry,
        feature_flags: p.feature_flags, points_balance: p.points_balance || 0, activeCount: 0, 
        joinDate: p.created_at, has_claimed_welcome_gift: p.has_claimed_welcome_gift
      }));
  }
  const counts: Record<string, number> = {};
  clients.forEach((c: any) => { if (c.user_id) counts[c.user_id] = (counts[c.user_id] || 0) + 1; });
  return profiles.map((p: any) => ({
    id: p.id, email: p.email, role: p.role, maxCharts: p.max_charts ?? getRoleQuotaDefaults(p.role).maxCharts, maxEditsPerChart: p.max_edits_per_chart ?? getRoleQuotaDefaults(p.role).maxEditsPerChart,
    isBanned: p.is_banned, can_use_divination: p.can_use_divination ?? true, accessExpiry: p.access_expiry,
    feature_flags: p.feature_flags, points_balance: p.points_balance || 0, activeCount: counts[p.id] || 0, 
    joinDate: p.created_at, has_claimed_welcome_gift: p.has_claimed_welcome_gift
  }));
};

export const updateProfile = async (id: string, updates: Partial<UserProfile>): Promise<boolean> => {
  const actor = await getMyProfile();
  if (!isOwner(actor)) return false;
  if (id === actor!.id && updates.role !== undefined && updates.role !== actor!.role) return false;
  if (id !== actor!.id && updates.role !== undefined && !['general', 'student'].includes(updates.role)) return false;
  const dbUpdates: any = { role: updates.role, max_charts: updates.maxCharts, max_edits_per_chart: updates.maxEditsPerChart, can_use_divination: updates.can_use_divination, access_expiry: updates.accessExpiry, feature_flags: updates.feature_flags };
  const { error } = await supabase.from('profiles').update(dbUpdates).eq('id', id);
  if (!error && typeof window !== 'undefined') window.dispatchEvent(new Event('permissions-updated'));
  return !error;
};

export const toggleUserBan = async (id: string, currentStatus: boolean): Promise<boolean> => {
  const { error } = await supabase.from('profiles').update({ is_banned: !currentStatus }).eq('id', id);
  return !error;
};

export const deleteUserProfile = async (targetUserId: string): Promise<boolean> => {
    const { data: { user: currentUser } } = await supabase.auth.getUser();
    if (currentUser?.email !== SUPER_VIEW_EMAIL) return false;
    const { error: deleteError } = await supabase.from('profiles').delete().eq('id', targetUserId);
    return !deleteError;
};

export const inviteUserByEmail = async (email: string): Promise<{ success: boolean; msg: string }> => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/login' });
    if (error) return { success: false, msg: error.message };
    return { success: true, msg: "邀請信已發送" };
};

export const bulkUpdateAccessExpiry = async (ids: string[], expiryDate: string): Promise<boolean> => {
    const timestamp = `${expiryDate} 23:59:59`; 
    const { error } = await supabase.from('profiles').update({ access_expiry: timestamp }).in('id', ids);
    return !error;
};

export const issueGuestToken = async (): Promise<string | null> => {
  const { data, error } = await supabase.rpc('issue_guest_token');
  if (error || !data?.success) return null;
  return data.token as string;
};

export const getPaywallPhase = async (): Promise<string> => {
  const { data, error } = await supabase.rpc('get_paywall_phase');
  if (error || !data) return 'ANNOUNCE_ONLY';
  return data;
};

export const getFeatureRuntime = async (featureKey: string): Promise<FeatureConfig | null> => {
    const { data } = await supabase.from('feature_configs').select('*').eq('feature_key', featureKey).maybeSingle();
    if (data) return data as FeatureConfig;
    return { feature_key: featureKey, name: '未知功能', is_active: true, is_paid: true, price: FALLBACK_COST, announcement: '' };
};

export const getFeatureConfigs = async (): Promise<FeatureConfig[]> => {
    const { data } = await supabase.from('feature_configs').select('*').order('feature_key');
    return data || [];
};

export const updateFeatureConfig = async (config: Partial<FeatureConfig>) => {
    if (!config.feature_key) return false;
    const { error } = await supabase.from('feature_configs').update({ is_active: config.is_active, is_paid: config.is_paid, price: config.price, announcement: config.announcement, updated_at: new Date().toISOString() }).eq('feature_key', config.feature_key);
    return !error;
};

// --- Client CRUD ---
const mapClientToEntity = (data: any): Client => ({
    birthSource:data.birth_source ?? null,
    id: data.id, user_id: data.user_id, name: data.name, gender: data.gender, birthYear: data.birth_year ?? data.birthYear, birthMonth: data.birth_month ?? data.birthMonth, birthDay: data.birth_day ?? data.birthDay, birthHour: data.birth_hour ?? data.birthHour, birthMinute: data.birth_minute ?? data.birthMinute, type: data.type, majorStars: data.major_stars, is_favorite: data.is_favorite ?? false
});

export const loadClients = async (loadAllForAdmin = false): Promise<Client[]> => {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const isSuperViewer = checkIsSuperAdmin(user.email);

  const pageSize = 1000;
  const clients: any[] = [];
  let from = 0;

  while (true) {
      let query = supabase.from('clients')
        .select('*')
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, from + pageSize - 1);

      if (!isSuperViewer || !loadAllForAdmin) {
          query = query.eq('user_id', user.id);
      }

      const { data, error } = await query;
      if (error) return [];

      clients.push(...(data || []));
      if (!data || data.length < pageSize) break;
      from += pageSize;
  }
  
  const userIdToEmailMap: Record<string, string> = { [user.id]: user.email || '' };
  const userIdToRoleMap: Record<string, UserProfile['role']> = {};
  if (isSuperViewer && loadAllForAdmin) {
      // Fetch all creator metadata, not just the first API page. Student grouping
      // is an owner-only view; never rewrite students' own chart categories.
      let profileFrom = 0;
      while (true) {
          const { data: profiles, error } = await supabase.from('profiles')
            .select('id, email, role').order('id').range(profileFrom, profileFrom + pageSize - 1);
          if (error) throw error;
          for (const profile of profiles || []) {
              userIdToEmailMap[profile.id] = profile.email || userIdToEmailMap[profile.id] || '';
              userIdToRoleMap[profile.id] = profile.role;
          }
          if (!profiles || profiles.length < pageSize) break;
          profileFrom += pageSize;
      }
  }
  
  return clients.map((item: any) => ({ ...mapClientToEntity(item), creatorEmail: userIdToEmailMap[item.user_id] || '', creatorRole: userIdToRoleMap[item.user_id], is_deleted: item.is_deleted }));
};

export const getClient = async (id: string): Promise<Client | null> => {
  const { data, error } = await supabase.from('clients').select('*').eq('id', id).single();
  if (error) return null;
  return { ...mapClientToEntity(data), is_deleted: data.is_deleted };
};

export const saveClient = async (clientData: any): Promise<string | null> => {
    if(clientData.birthSource){
      clientData={...clientData,birthSource:validateExchange(clientData.birthSource)};
      if(!Object.entries(exchangeToEngine(clientData.birthSource)).every(([k,v])=>clientData[k]===v))throw new Error('原始出生資料與排盤資料不一致，請重新核對');
    }
    if (clientData.id && !clientData.id.toString().startsWith('temp-') && clientData.id !== '') {
        const dbPayload: any = {};
        if (clientData.name) dbPayload.name = clientData.name;
        if (clientData.gender) dbPayload.gender = clientData.gender;
        if (clientData.birthYear !== undefined) dbPayload.birth_year = clientData.birthYear;
        if (clientData.birthMonth !== undefined) dbPayload.birth_month = clientData.birthMonth;
        if (clientData.birthDay !== undefined) dbPayload.birth_day = clientData.birthDay;
        if (clientData.birthHour !== undefined) dbPayload.birth_hour = clientData.birthHour;
        if (clientData.birthMinute !== undefined) dbPayload.birth_minute = clientData.birthMinute;
        if (clientData.birthSource !== undefined) dbPayload.birth_source = clientData.birthSource;
        if (clientData.type) dbPayload.type = clientData.type;
        if (clientData.majorStars) dbPayload.major_stars = clientData.majorStars;
        if (clientData.is_favorite !== undefined) dbPayload.is_favorite = clientData.is_favorite;
        const { error } = await supabase.from('clients').update(dbPayload).eq('id', clientData.id);
        if(error)throw new Error(error.code==='PGRST204'?'資料庫尚未啟用命例交換欄位，請由管理者先套用 migration；本次未儲存':'命盤儲存失敗，請確認連線與權限後重試；輸入內容仍保留');
        return !error ? clientData.id : null;
    } else {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return null;
        const dbPayload = { user_id: user.id, name: clientData.name, gender: clientData.gender, birth_year: clientData.birthYear, birth_month: clientData.birthMonth, birth_day: clientData.birthDay, birth_hour: clientData.birthHour, birth_minute: clientData.birthMinute, type: clientData.type, major_stars: clientData.majorStars, is_favorite: clientData.is_favorite ?? false };
        const { data, error } = await supabase.from('clients').insert({...dbPayload,...(clientData.birthSource!==undefined?{birth_source:clientData.birthSource}:{})}).select().single();
        if(error?.code==='PGRST204')throw new Error('資料庫尚未啟用命例交換欄位，請由管理者先套用 migration；本次未儲存');
        if (error) throw new Error('命盤儲存失敗，請確認連線與權限後重試；輸入內容仍保留');
        return data.id;
    }
};

export const deleteClient = async (id: string): Promise<boolean> => {
    const { error } = await supabase.from('clients').update({ is_deleted: true }).eq('id', id);
    return !error;
};

export const toggleFavorite = async (id: string, is_favorite: boolean): Promise<boolean> => {
    const { error } = await supabase.from('clients').update({ is_favorite }).eq('id', id);
    return !error;
};

export const getUsedChartCount = async (userId: string): Promise<number> => {
    const { count } = await supabase.from('clients').select('*', { count: 'exact', head: true }).eq('user_id', userId).eq('is_deleted', false);
    return count || 0;
};

// --- Relationship ---
export const getRelationships = async (clientId: string): Promise<Relationship[]> => {
    const { data, error } = await supabase.from('relationships').select(`*, to_c:clients!to_client_id (*)`).eq('from_client_id', clientId);
    if (error || !data) return [];
    return data.map((r: any) => ({ id: r.id, from_client_id: r.from_client_id, to_client_id: r.to_client_id, relation_type: r.relation_type, related_client: mapClientToEntity(r.to_c) }));
};

export const toggleVip = async (id: string, isVip: boolean): Promise<boolean> => {
    const { error } = await supabase.from('clients').update({ type: isVip ? 'VIP' : '客戶' }).eq('id', id);
    return !error;
};

export const getRelationshipNetwork = async (rootClientId: string): Promise<Relationship[]> => {
    const rootClient = await getClient(rootClientId);
    if (!rootClient) return [];

    const clients = new Map<string, Client>([[rootClient.id, rootClient]]);
    const rowsById = new Map<string, Relationship>();
    const visitedClientIds = new Set<string>();
    let frontier = [rootClientId];

    // 由目前命主逐層向外查找，不讀取使用者的整張關係表。
    // 同時查入向與出向，可兼容早期只有單向紀錄的關係資料。
    while (frontier.length > 0) {
        const currentIds = frontier.filter((id) => !visitedClientIds.has(id));
        if (currentIds.length === 0) break;
        currentIds.forEach((id) => visitedClientIds.add(id));

        const [outgoingResult, incomingResult] = await Promise.all([
            supabase.from('relationships')
                .select(`*, to_c:clients!to_client_id (*)`)
                .in('from_client_id', currentIds),
            supabase.from('relationships')
                .select(`*, from_c:clients!from_client_id (*)`)
                .in('to_client_id', currentIds),
        ]);

        if (outgoingResult.error || incomingResult.error) {
            console.error('Failed to load relationship network:', outgoingResult.error || incomingResult.error);
            return [];
        }
        const nextIds = new Set<string>();

        for (const row of outgoingResult.data || []) {
            const fromClient = clients.get(row.from_client_id);
            if (!fromClient || !row.to_c || row.to_c.is_deleted === true) continue;
            const toClient = mapClientToEntity(row.to_c);
            clients.set(toClient.id, toClient);
            rowsById.set(row.id, {
                id: row.id,
                from_client_id: row.from_client_id,
                to_client_id: row.to_client_id,
                relation_type: row.relation_type,
                from_client: fromClient,
                to_client: toClient,
            });
            if (!visitedClientIds.has(toClient.id)) nextIds.add(toClient.id);
        }

        for (const row of incomingResult.data || []) {
            const toClient = clients.get(row.to_client_id);
            if (!toClient || !row.from_c || row.from_c.is_deleted === true) continue;
            const fromClient = mapClientToEntity(row.from_c);
            clients.set(fromClient.id, fromClient);
            rowsById.set(row.id, {
                id: row.id,
                from_client_id: row.from_client_id,
                to_client_id: row.to_client_id,
                relation_type: row.relation_type,
                from_client: fromClient,
                to_client: toClient,
            });
            if (!visitedClientIds.has(fromClient.id)) nextIds.add(fromClient.id);
        }

        frontier = Array.from(nextIds);
    }

    // 新版資料會為同一關係保存正反兩筆；畫面只需要一條連線。
    const relationshipsByPair = new Map<string, Relationship>();
    rowsById.forEach((relationship) => {
        const pairKey = [relationship.from_client_id, relationship.to_client_id].sort().join(':');
        if (!relationshipsByPair.has(pairKey)) relationshipsByPair.set(pairKey, relationship);
    });
    return Array.from(relationshipsByPair.values());
};

// [修改] 支援雙向寫入
export const addRelationship = async (fromId: string, toId: string, type: string, inverseType: string): Promise<boolean> => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    const { error } = await supabase.from('relationships').insert([
        { user_id: user.id, from_client_id: fromId, to_client_id: toId, relation_type: type },
        { user_id: user.id, from_client_id: toId, to_client_id: fromId, relation_type: inverseType }
    ]);
    return !error;
};

export const deleteRelationship = async (relId: string): Promise<boolean> => {
    const { error } = await supabase.from('relationships').delete().eq('id', relId);
    return !error;
};

// [新增] 支援雙向刪除
export const deleteRelationshipPair = async (clientA_Id: string, clientB_Id: string): Promise<boolean> => {
    const { error } = await supabase.from('relationships')
        .delete()
        .or(`and(from_client_id.eq.${clientA_Id},to_client_id.eq.${clientB_Id}),and(from_client_id.eq.${clientB_Id},to_client_id.eq.${clientA_Id})`);
    return !error;
};

export const getUserCustomRelationTypes = async (): Promise<string[]> => { return []; };

// --- Store & Subscription Logic ---
export const getPointPacks = async (showInactive = false): Promise<PointPack[]> => {
    let query = supabase.from('point_packs').select('*').order('price_ntd', { ascending: true });
    if (!showInactive) query = query.eq('is_active', true);
    const { data } = await query;
    return data || [];
};

export const getPointsLedger = async (userId: string): Promise<PointsLedger[]> => {
    const { data } = await supabase.from('points_ledger').select('*').eq('user_id', userId).order('created_at', { ascending: false });
    return data || [];
};

export const getPointTransactions = async (userId: string): Promise<PointTransaction[]> => {
    const { data, error } = await supabase.from('point_transactions').select(`*, pack:point_packs(name)`).eq('user_id', userId).order('created_at', { ascending: false });
    if (error || !data) return [];
    return data.map((t: any) => ({ ...t, pack_name: t.pack?.name }));
};

export const createPointTransaction = async (packId: string): Promise<string | null> => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data: pack } = await supabase.from('point_packs').select('*').eq('id', packId).single();
    if (!pack) return null;
    const { data, error } = await supabase.from('point_transactions').insert({ user_id: user.id, point_pack_id: pack.id, price_ntd_snapshot: pack.price_ntd, base_points_snapshot: pack.base_points, bonus_points_snapshot: pack.bonus_points, first_time_bonus_points_snapshot: pack.first_time_bonus_points || 0, status: 'PENDING', provider: 'ECPAY' }).select().single();
    if (error) return null;
    return data.id;
};

export const adminAdjustPoints = async (targetUserId: string, delta: number, reason: string): Promise<boolean> => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    const { error } = await supabase.rpc('admin_adjust_points', { p_target_user_id: targetUserId, p_delta: delta, p_reason: reason, p_admin_id: user.id });
    return !error;
};

export const claimWelcomeGift = async (): Promise<boolean> => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    const { data, error } = await supabase.rpc('claim_welcome_gift');
    return !error && data === true;
};

export const consumeDivinationV2 = async (options?: any, guestToken?: string | null): Promise<{ success: boolean; message?: string; remainingTrials?: number; ok?: boolean; skipped?: boolean }> => {
    const config = await getFeatureRuntime('lucky_divination');
    if (config && !config.is_paid) return { success: true, message: '目前免費', skipped: true };
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
        const { data: profile } = await supabase.from('profiles').select('access_expiry').eq('id', user.id).single();
        if (profile && profile.access_expiry) {
            const expiry = new Date(profile.access_expiry);
            if (expiry > new Date()) return { success: true, message: 'VIP', skipped: true };
        }
    }
    const storageKey = 'dabao_divination_trials';
    const usedTrials = parseInt(localStorage.getItem(storageKey) || '0', 10);
    const MAX_TRIALS = 3;
    if (usedTrials < MAX_TRIALS) {
        localStorage.setItem(storageKey, (usedTrials + 1).toString());
        return { success: true, remainingTrials: MAX_TRIALS - usedTrials - 1 };
    }
    return { success: false, message: '免費次數已用完，請升級訂閱方案解鎖無限次數。' };
};

export const consumeFeature = async (featureKey: string, cost: number) => { return await consumeDivinationV2({}); };

export const simulatePaymentSuccess = async (transactionId: string): Promise<boolean> => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    const { data: trans } = await supabase.from('point_transactions').select('*').eq('id', transactionId).single();
    if (!trans) return false;
    const { count, error: countError } = await supabase.from('point_transactions').select('*', { count: 'exact', head: true }).eq('user_id', user.id).eq('point_pack_id', trans.point_pack_id).eq('status', 'SUCCESS');
    const isFirstTime = count === 0;
    const firstTimeBonus = isFirstTime ? (trans.first_time_bonus_points_snapshot || 0) : 0;
    const daysToAdd = (trans.base_points_snapshot || 0) + (trans.bonus_points_snapshot || 0) + firstTimeBonus;
    const { data: profile } = await supabase.from('profiles').select('access_expiry').eq('id', user.id).single();
    if (!profile) return false;
    let newExpiry = new Date();
    if (profile.access_expiry) {
        const currentExpiry = new Date(profile.access_expiry);
        if (currentExpiry > new Date()) newExpiry = currentExpiry;
    }
    newExpiry.setDate(newExpiry.getDate() + daysToAdd);
    const { error: updateError } = await supabase.from('profiles').update({ access_expiry: newExpiry.toISOString() }).eq('id', user.id);
    if (updateError) return false;
    const { error: transError } = await supabase.from('point_transactions').update({ status: 'SUCCESS' }).eq('id', transactionId);
    return !transError;
};

// --- Divination Content ---
export const getDivinationResult = async (category: string, zhi: string, gan: string) => { const { data } = await supabase.from('divination_contents').select('*').eq('category', category).eq('zhi', zhi).eq('gan', gan).maybeSingle(); return data; };
export const getAllDivinationContents = async () => { const { data } = await supabase.from('divination_contents').select('*'); const dbMap: any = {}; data?.forEach((row: any) => { dbMap[`${row.category}-${row.zhi}-${row.gan}`] = row; }); return dbMap; };
export const saveDivinationContent = async (category: string, zhi: string, gan: string, content: string, luck: string) => { const { error } = await supabase.from('divination_contents').upsert({ category, zhi, gan, content, luck }, { onConflict: 'category,zhi,gan' }); return !error; };
export const deleteDivinationContent = async (category: string, zhi: string, gan: string) => { const { error } = await supabase.from('divination_contents').delete().eq('category', category).eq('zhi', zhi).eq('gan', gan); return !error; };
export const bulkUploadDivination = async (items: any[]) => { const { error } = await supabase.from('divination_contents').upsert(items, { onConflict: 'category,zhi,gan' }); return !error; };

// --- Year Advice ---
export const loadYearAdviceRules = async (): Promise<YearAdviceRule[]> => { const { data } = await supabase.from('year_advice_rules').select('*'); return data || []; };
export const saveYearAdviceRule = async (rule: any) => { const { error } = await supabase.from('year_advice_rules').upsert(rule); return !error; };
export const deleteYearAdviceRule = async (id: string) => { const { error } = await supabase.from('year_advice_rules').delete().eq('id', id); return !error; };

// --- Admin ---
export const adminBulkUpdateMaxCharts = async (userIds: string[], value: number, mode: 'add' | 'set'): Promise<boolean> => { const { error } = await supabase.rpc('admin_bulk_update_max_charts', { p_user_ids: userIds, p_value: value, p_mode: mode }); return !error; };

// -----------------------------------------------------------
// --- Booking System API ---
// -----------------------------------------------------------
export const getBookingSettings = async (): Promise<BookingSettings | null> => {
    const { data } = await supabase.from('booking_settings').select('*').eq('id', 1).maybeSingle();
    return data;
};

export const updateBookingSettings = async (settings: Partial<BookingSettings>): Promise<boolean> => {
    const { error } = await supabase.from('booking_settings').upsert({ id: 1, ...settings });
    return !error;
};

export const getScheduleExceptions = async (startDate: string, endDate: string): Promise<ScheduleException[]> => {
    const { data } = await supabase.from('schedule_exceptions').select('*').gte('exception_date', startDate).lte('exception_date', endDate);
    return data || [];
};

export const setScheduleException = async (payload: Partial<ScheduleException>): Promise<boolean> => {
    const { error } = await supabase.from('schedule_exceptions').upsert(payload, { onConflict: 'exception_date' });
    return !error;
};

export const deleteScheduleException = async (dateStr: string): Promise<boolean> => {
    const { error } = await supabase.from('schedule_exceptions').delete().eq('exception_date', dateStr);
    return !error;
};

export const getRecurringBlocks = async (): Promise<RecurringBlock[]> => {
    const { data } = await supabase.from('recurring_blocks')
        .select('*')
        .order('day_of_week', { ascending: true })
        .order('start_time', { ascending: true });
    return data || [];
};

export const saveRecurringBlock = async (block: Partial<RecurringBlock>): Promise<boolean> => {
    const { error } = await supabase.from('recurring_blocks').upsert(block);
    if (error) console.error("Error saving recurring block:", error);
    return !error;
};

export const deleteRecurringBlock = async (id: string): Promise<boolean> => {
    const { error } = await supabase.from('recurring_blocks').delete().eq('id', id);
    return !error;
};

export const getReservations = async (startDate: string, endDate: string): Promise<Reservation[]> => {
    const { data } = await supabase.from('reservations').select('*').gte('start_time', startDate).lte('start_time', endDate).order('start_time', { ascending: true });
    return data || [];
};

export const getAllFutureReservations = async (): Promise<Reservation[]> => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const { data } = await supabase
        .from('reservations')
        .select('*')
        .neq('status', 'BLOCKED')
        .gte('start_time', today.toISOString())
        .order('start_time', { ascending: true });
    return data || [];
};

export const bookReservation = async (payload: any): Promise<boolean> => {
    const { data, error } = await supabase.rpc('book_reservation', { p_service_type: payload.service_type, p_duration_mins: payload.duration_mins, p_start_time: payload.start_time, p_end_time: payload.end_time, p_client_name: payload.client_name, p_client_line_id: payload.client_line_id, p_client_email: payload.client_email });
    if (error) { console.error("Booking RPC failed:", error); return false; }
    return data === true; 
};

export const addScheduleBlock = async (payload: { start_time: string, end_time: string }): Promise<boolean> => {
    const durationMins = (new Date(payload.end_time).getTime() - new Date(payload.start_time).getTime()) / 60000;
    if (durationMins <= 0) return false;
    
    const { error } = await supabase.from('reservations').insert({
        id: crypto.randomUUID(), 
        service_type: '私人行程',
        duration_mins: durationMins,
        start_time: payload.start_time,
        end_time: payload.end_time,
        client_name: '系統保留',
        client_line_id: 'system',
        client_email: '',
        status: 'BLOCKED'
    });
    if (error) { console.error("Add Block failed:", error); return false; }
    return true;
};

export const deleteReservation = async (id: string): Promise<boolean> => {
    const { error } = await supabase.from('reservations').delete().eq('id', id);
    return !error;
};

export const getBookingServices = async (): Promise<ServiceType[]> => {
    const { data } = await supabase.from('booking_services').select('*').order('sort_order', { ascending: true });
    return data || [];
};

export const saveBookingService = async (service: Partial<ServiceType>): Promise<boolean> => {
    const { error } = await supabase.from('booking_services').upsert(service);
    return !error;
};

export const deleteBookingService = async (id: string): Promise<boolean> => {
    const { error } = await supabase.from('booking_services').delete().eq('id', id);
    return !error;
};

export const getAllReservationsHistory = async (): Promise<Reservation[]> => {
    const { data } = await supabase
        .from('reservations')
        .select('*')
        .neq('status', 'BLOCKED') 
        .order('start_time', { ascending: false });
    return data || [];
};

export const getReservationById = async (id: string): Promise<Reservation | null> => {
    const { data } = await supabase.from('reservations').select('*').eq('id', id).maybeSingle();
    return data;
};

export const getReservationsByEmail = async (email: string): Promise<Reservation[]> => {
    const today = new Date();
    today.setHours(0,0,0,0);
    const { data } = await supabase.from('reservations')
        .select('*')
        .eq('client_email', email)
        .gte('start_time', today.toISOString())
        .neq('status', 'BLOCKED')
        .order('start_time', { ascending: true });
    return data || [];
};
