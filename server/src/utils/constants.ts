export const CITIES = ['Casablanca', 'Marrakech', 'Rabat', 'Tanger', 'Agadir', 'Fès', 'Meknès', 'Oujda', 'Essaouira', 'Tétouan', 'El Jadida', 'Kénitra', 'Mohammedia', 'Dakhla', 'Laâyoune', 'Nador', 'Beni Mellal', 'Ouarzazate'] as const;
export const LOCALES = ['fr', 'en', 'ar', 'ary'] as const;
export type Locale = (typeof LOCALES)[number];
export const PLAN_CODES = ['starter', 'pro', 'elite'] as const;
export type PlanCode = (typeof PLAN_CODES)[number];
export const REQUEST_STATUSES = ['pending', 'accepted', 'up_next', 'playing', 'played', 'declined'] as const;
export const OPEN_STATUSES = ['pending', 'accepted', 'up_next'] as const;
export const REFUND_POLICIES = ['none', 'declined', 'not_played'] as const;
