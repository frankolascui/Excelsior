// Monedas y tienda de recompensas. El saldo se deriva: lo ganado (XP, bosses, reinos) menos lo gastado.
import type { GameState, Purchase, Reward } from './types';
import type { IconName } from './icon-data';
import { dayKey, earnedXp, habitPausedOn, isHabitDone, prevActiveDay, shiftDay, shieldedDays, uid } from './game';
import { bossLoot, defeatedBosses } from './bosses';
import { kingdomProgress } from './kingdoms';
import { trophyCoins } from './trophies';
import { healthCoins } from './health';

export const COIN_RULES = {
  xpPerCoin: 7, // 1 moneda por cada 7 XP (desde xpPerCoinSince; antes 5)
  oldXpPerCoin: 5,
  /** Cambio de 5 a 7 XP por moneda: el XP ganado antes sigue a 5 para que nadie pierda monedas. Poner aquí el día de publicar. */
  xpPerCoinSince: new Date('2026-11-23T00:00:00').getTime(),
  kingdomBonusPerBuilding: 10, // tributo por construcción levantada, desde que el reino es Villa
  kingdomMinBuildings: 3, // Villa
};

/** Categorías de la tienda, de lo pequeño a lo grande. */
export type RewardCategory = 'descanso' | 'ocio' | 'caprichos' | 'grandes';
export const REWARD_CATEGORIES: { id: RewardCategory; name: string; icon: IconName; hint: string }[] = [
  { id: 'descanso', name: 'Descanso', icon: 'sleep', hint: 'Recargar sin culpa' },
  { id: 'ocio', name: 'Ocio', icon: 'gamepad', hint: 'Series, juegos, planes' },
  { id: 'caprichos', name: 'Caprichos', icon: 'burger', hint: 'Antojos y compras pequeñas' },
  { id: 'grandes', name: 'Premios grandes', icon: 'trophy', hint: 'Para los que se ganan a pulso' },
];

/** Iconos sugeridos al crear una recompensa (también se puede escribir cualquier emoji). */
export const REWARD_ICONS: IconName[] = [
  'present', 'tv', 'gamepad', 'film', 'burger', 'pizza', 'ice-cream', 'cake', 'beer', 'coffee-cup', 'sleep', 'bath', 'meditation', 'spa',
  'palm', 'headphones', 'guitar', 'books', 'shopping-bag', 'shoe', 'ball', 'mountain-climb', 'plane', 'ticket', 'trophy',
];

const DEFAULTS: [string, string, number, RewardCategory][] = [
  ['Ver un episodio de una serie', 'tv', 25, 'ocio'],
  ['Siesta larga sin alarma', 'sleep', 30, 'descanso'],
  ['1 hora de videojuegos', 'gamepad', 40, 'ocio'],
  ['Comida trampa', 'burger', 80, 'caprichos'],
  ['Salir con amigos', 'beer', 100, 'ocio'],
  ['Día libre sin culpa', 'palm', 350, 'grandes'],
  ['Comprarme algo que llevo tiempo queriendo', 'shopping-bag', 600, 'grandes'],
];

export function defaultRewards(now: number): Reward[] {
  return DEFAULTS.map(([name, icon, cost, category], i) => ({ id: `r${i}-${now.toString(36)}`, name, icon, cost, category, createdAt: now }));
}

const isCategory = (c: unknown): c is RewardCategory => REWARD_CATEGORIES.some((x) => x.id === c);

/** Categoría de una recompensa: la elegida o, en las antiguas, deducida del nombre y el precio. */
export function rewardCategory(r: Pick<Reward, 'name' | 'cost'> & { category?: string }): RewardCategory {
  if (isCategory(r.category)) return r.category;
  const n = r.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (r.cost >= 250) return 'grandes';
  if (/siesta|dormir|descans|relaj|libre|bano|masaje|spa|tumbar|meditar|paseo/.test(n)) return 'descanso';
  if (/comida|comer|pizza|hamburg|dulce|helado|chuche|postre|cafe|compra|capricho|ropa|pedir/.test(n)) return 'caprichos';
  return 'ocio';
}

/** XP que vale una moneda en ese momento (5 antes del cambio, 7 después). */
export const xpPerCoinAt = (now: number) => (now < COIN_RULES.xpPerCoinSince ? COIN_RULES.oldXpPerCoin : COIN_RULES.xpPerCoin);

/** Monedas ganadas por reino completado (0 si no cuenta). */
export function kingdomBonus(s: GameState, kingdomId: string): number {
  const { built } = kingdomProgress(s, kingdomId);
  return built >= COIN_RULES.kingdomMinBuildings ? built * COIN_RULES.kingdomBonusPerBuilding : 0;
}

export function coinsEarned(s: GameState, now: number) {
  const oldXp = s.xp.reduce((n, t) => n + (t.at < COIN_RULES.xpPerCoinSince ? t.amount : 0), 0);
  const fromXp = Math.floor(oldXp / COIN_RULES.oldXpPerCoin + (earnedXp(s) - oldXp) / COIN_RULES.xpPerCoin);
  const fromBosses = defeatedBosses(s, now).reduce((n, b) => n + bossLoot(s, b, now), 0);
  const fromKingdoms = s.kingdoms.reduce((n, k) => n + kingdomBonus(s, k.id), 0);
  const fromSocial = trophyCoins(s); // MVP de gremio y coronas semanales
  const fromHealth = healthCoins(s); // obras del Reino de la Salud
  const fromDuels = (s.duels ?? []).reduce((n, d) => n + (d.result?.coins ?? 0), 0); // duelos de la Arena
  return { fromXp, fromBosses, fromDuels, fromKingdoms: fromKingdoms + fromHealth, fromSocial, total: fromXp + fromBosses + fromDuels + fromKingdoms + fromHealth + fromSocial };
}

export function coinsSpent(s: GameState): number {
  return s.purchases.reduce((n, p) => n + p.cost, 0);
}

/** Saldo (puede ser negativo si deshaces XP después de gastar). */
export function coinBalance(s: GameState, now: number): number {
  return coinsEarned(s, now).total - coinsSpent(s);
}

export function addReward(s: GameState, r: { name: string; icon: string; cost: number; category?: RewardCategory }, now: number): GameState {
  const reward: Reward = { id: uid(), name: r.name.trim(), icon: r.icon.trim() || 'present', cost: Math.max(1, Math.round(r.cost)), createdAt: now };
  if (r.category) reward.category = r.category;
  return { ...s, rewards: [...s.rewards, reward] };
}

/** Edita una recompensa (los canjes antiguos guardan su propio precio y no cambian). */
export function updateReward(s: GameState, id: string, patch: { name?: string; icon?: string; cost?: number; category?: RewardCategory }): GameState {
  return {
    ...s,
    rewards: s.rewards.map((r) => {
      if (r.id !== id) return r;
      const next = { ...r };
      if (patch.name?.trim()) next.name = patch.name.trim();
      if (patch.icon?.trim()) next.icon = patch.icon.trim();
      if (patch.cost !== undefined && patch.cost > 0) next.cost = Math.max(1, Math.round(patch.cost));
      if (patch.category) next.category = patch.category;
      return next;
    }),
  };
}

export function deleteReward(s: GameState, id: string): GameState {
  return { ...s, rewards: s.rewards.filter((r) => r.id !== id) };
}

/** Canjea una recompensa si hay saldo. */
export function buyReward(s: GameState, rewardId: string, now: number): { state: GameState; ok: boolean } {
  const r = s.rewards.find((x) => x.id === rewardId);
  if (!r || coinBalance(s, now) < r.cost) return { state: s, ok: false };
  const purchase = { id: uid(), rewardId, name: r.name, icon: r.icon, cost: r.cost, at: now, usedAt: null };
  return { state: { ...s, purchases: [...s.purchases, purchase] }, ok: true };
}

/** Premios canjeados que aún no has usado (el cofre), del más antiguo al más nuevo. Los escudos van aparte. */
export function unusedPurchases(s: GameState): Purchase[] {
  return s.purchases.filter((p) => p.usedAt === null && p.rewardId !== SHIELD.id);
}

// ---------- Escudo de racha ----------

/**
 * Objeto fijo de la tienda: congela la racha de un hábito diario salvando el día de ayer, si anteayer lo hiciste.
 * Precio subido de 50 a 150 el 2026-11-18 (≈ 750 XP, unos 3 días normales) y máximo 2 guardados (pedido de Nicolas).
 * Los escudos ya comprados conservan el precio que costaron.
 */
export const SHIELD = { id: 'streak-shield', name: 'Escudo de racha', icon: 'shield', cost: 150, max: 2 } as const; // max = SHIELD_MAX de game.ts (import circular: no se puede leer aquí al cargar)

/** Escudos comprados que aún no has usado. */
export function shieldsLeft(s: GameState): number {
  return s.purchases.filter((p) => p.rewardId === SHIELD.id && p.usedAt === null).length;
}

export function buyShield(s: GameState, now: number): { state: GameState; ok: boolean } {
  if (shieldsLeft(s) >= SHIELD.max || coinBalance(s, now) < SHIELD.cost) return { state: s, ok: false };
  const purchase: Purchase = { id: uid(), rewardId: SHIELD.id, name: SHIELD.name, icon: SHIELD.icon, cost: SHIELD.cost, at: now, usedAt: null };
  return { state: { ...s, purchases: [...s.purchases, purchase] }, ok: true };
}

/**
 * Día que un escudo puede salvar ahora: solo ayer, si lo fallaste, anteayer lo hiciste y el hábito ya existía.
 * Ni días más antiguos ni futuros. Null si no se puede.
 */
export function shieldableDay(s: GameState, habitId: string, now: number): string | null {
  const h = s.habits.find((x) => x.id === habitId);
  if (!h || h.frequency === 'weekly') return null;
  const y = dayKey(shiftDay(now, -1));
  if (y < dayKey(h.createdAt) || isHabitDone(s, habitId, y) || shieldedDays(s, habitId).has(y) || habitPausedOn(s, habitId, y)) return null;
  return isHabitDone(s, habitId, dayKey(prevActiveDay(s, habitId, shiftDay(now, -1)))) ? y : null;
}

/** Usa un escudo del cofre en ese día fallado. */
export function spendShield(s: GameState, habitId: string, day: string, now: number): { state: GameState; ok: boolean } {
  const p = s.purchases.find((x) => x.rewardId === SHIELD.id && x.usedAt === null);
  if (!p || shieldableDay(s, habitId, now) !== day) return { state: s, ok: false };
  return { state: { ...s, purchases: s.purchases.map((x) => (x.id === p.id ? { ...x, usedAt: now, shield: { habitId, day } } : x)) }, ok: true };
}

/** Puedes devolver al cofre un premio usado durante este rato (por si lo pulsaste sin querer). */
export const UNDO_USE_MS = 24 * 3600_000;

/** Premios del cofre ya usados, del más reciente al más antiguo (sin escudos ni canjes antiguos sin fecha). */
export function usedPurchases(s: GameState): Purchase[] {
  return s.purchases.filter((p) => typeof p.usedAt === 'number' && p.rewardId !== SHIELD.id).sort((a, b) => (b.usedAt as number) - (a.usedAt as number));
}

/** Devuelve al cofre un premio usado hace menos de UNDO_USE_MS. Los escudos no (los gasta un hábito). */
export function returnPurchase(s: GameState, purchaseId: string, now: number): GameState {
  const p = s.purchases.find((x) => x.id === purchaseId);
  if (!p || p.rewardId === SHIELD.id || typeof p.usedAt !== 'number' || now - p.usedAt > UNDO_USE_MS) return s;
  return { ...s, purchases: s.purchases.map((x) => (x.id === purchaseId ? { ...x, usedAt: null } : x)) };
}

/** Usa un premio del cofre. */
export function consumePurchase(s: GameState, purchaseId: string, now: number): GameState {
  return { ...s, purchases: s.purchases.map((p) => (p.id === purchaseId && p.usedAt === null ? { ...p, usedAt: now } : p)) };
}

/** Devuelve las monedas de un canje (por si fue sin querer). */
export function refundPurchase(s: GameState, purchaseId: string): GameState {
  return { ...s, purchases: s.purchases.filter((p) => p.id !== purchaseId) };
}

/** Veces que has canjeado cada recompensa. */
export function purchaseCounts(s: GameState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of s.purchases) out[p.rewardId] = (out[p.rewardId] ?? 0) + 1;
  return out;
}

/** El premio más barato que aún no puedes pagar: «te faltan N monedas» (≈ N × 5 XP). Null si puedes con todos. */
export function nextReward(s: GameState, now: number): { reward: Reward; missing: number; xp: number } | null {
  const balance = coinBalance(s, now);
  const next = s.rewards.filter((r) => r.cost > balance).sort((a, b) => a.cost - b.cost)[0];
  if (!next) return null;
  const missing = next.cost - balance;
  return { reward: next, missing, xp: missing * xpPerCoinAt(now) };
}
