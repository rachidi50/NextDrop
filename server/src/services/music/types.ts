export interface Track { provider: string; trackId: string; title: string; artist: string; album: string; artwork?: string; duration?: number; explicit: boolean }
export interface MusicProvider { name: string; search(q: string, limit: number): Promise<Track[]>; get(id: string): Promise<Track | null> }
