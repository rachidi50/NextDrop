export interface Track { provider: string; trackId: string; title: string; artist: string; album?: string; artwork?: string; duration?: number; explicit?: boolean }
export interface QueueItem { id: string; track: Track; status: string; votes: number; nickname?: string; boosted: boolean; tipTotal: number | null; position: number }
export interface LiveState { status: 'scheduled' | 'live' | 'ended'; settings: { requestsPaused: boolean; freeRequests: boolean; minTip: number; showTipTotals: boolean; allowDedications: boolean; tipPresets: number[]; refundPolicy: 'none' | 'declined' | 'not_played'; blockExplicit: boolean }; nowPlaying: { title: string; artist: string; artwork?: string } | null; queue: QueueItem[] }
export interface EventData {
  event: { slug: string; name: string; venue: string; city: string; startsAt: string; coverUrl?: string; theme: { accent?: string; background?: string; welcome?: string } | null; hideBranding: boolean };
  dj: { stageName: string; avatarUrl?: string; logoUrl?: string; socials: Record<string, string> | null; accent: string | null; city: string };
  live: LiveState; me: { nickname?: string; blocked: boolean; voted: string[]; requests: { id: string; title: string; artist: string; artwork?: string; status: string }[] };
  limits: { minTip: number; maxTip: number }; simulatedPayments: boolean;
}
