import { normalizeText } from '../queue.js';
import type { MusicProvider, Track } from './types.js';

// title | artist | album | seconds | explicit
const RAW = `Spider|GIMS|Le Nord se souvient|188
La Vie|Dystinct|LAYALI|163
Business|Dystinct|BABABA WORLD|171
Darba|Dystinct|LAYALI|158
Tek Tek|Dystinct|LAYALI|176
Ghazali|Dystinct|My Voice|190
Enty|Saad Lamjarred|Enty|222
Lm3allem|Saad Lamjarred|Lm3allem|252
Ghazali|Saad Lamjarred|Ghazali|213
Adda El Kalam|Saad Lamjarred|Adda El Kalam|218
Daba|ElGrande Toto|Caméléon|164|1
Mghayer|ElGrande Toto|Caméléon|181|1
Love Nwantiti (North African Remix)|CKay, ElGrande Toto|Love Nwantiti|191
Salade Coco|ElGrande Toto|27|176|1
Hors Série|ElGrande Toto|Single|169|1
C'est La Vie|Khaled|C'est La Vie|230
Didi|Khaled|Khaled|302
Aïcha|Khaled|Sahra|261
Abdel Kader|Khaled, Rachid Taha, Faudel|1,2,3 Soleils|410
Ya Rayah|Rachid Taha|Diwân|376
Desert Rose|Sting, Cheb Mami|Brand New Day|285
Kifach|Tiiw Tiiw|Single|203
Ghaltana|Ihab Amir|Single|214
Ana Dini Dine Allah|Nass El Ghiwane|Essiniya|356
Magic In The Air|Magic System, Chawki|Africainement Vôtre|234
Time Of Our Lives|Chawki|Single|208
Habibi I Love You|Chawki|Single|211
Ya Lili|Balti, Hamouda|Ya Lili|261
Djadja|Aya Nakamura|NAKAMURA|171|1
Copines|Aya Nakamura|NAKAMURA|172|1
Calm Down|Rema|Rave & Roses|220
Water|Tyla|TYLA|200
Last Last|Burna Boy|Love, Damini|173|1
Essence|Wizkid, Tems|Made in Lagos|248
Jerusalema|Master KG, Nomcebo Zikode|Jerusalema|343
Move|Adam Port, Stryv, Malachiii|Move|178
Anyma Syren|Anyma, Rebūke|Genesys|243
Innerbloom|RÜFÜS DU SOL|Bloom|578
The Less I Know The Better|Tame Impala|Currents|216
Glue|BICEP|BICEP|269
Cola|CamelPhat, Elderbrook|Cola|222
Losing It|FISHER|Losing It|248
Rumble|Skrillex, Fred again.., Flowdan|Quest For Fire|146
Marea (We've Lost Dancing)|Fred again.., The Blessed Madonna|Actual Life|285
One More Time|Daft Punk|Discovery|320
Around The World|Daft Punk|Homework|429
Titanium|David Guetta, Sia|Nothing but the Beat|245
Wake Me Up|Avicii|True|247
Levels|Avicii|Levels|200
Blinding Lights|The Weeknd|After Hours|200
Starboy|The Weeknd, Daft Punk|Starboy|230|1
Danza Kuduro|Don Omar, Lucenzo|Meet the Orphans|198
Gasolina|Daddy Yankee|Barrio Fino|192
Despacito|Luis Fonsi, Daddy Yankee|VIDA|228
I Gotta Feeling|The Black Eyed Peas|THE E.N.D.|289
Uptown Funk|Mark Ronson, Bruno Mars|Uptown Special|270
Levitating|Dua Lipa|Future Nostalgia|203
Alors on danse|Stromae|Cheese|206
Papaoutai|Stromae|Racine carrée|232
Show Me Love|Robin S.|Show Me Love|253`;

export const CATALOG: Track[] = RAW.split('\n').map((l, i) => {
  const [title, artist, album, sec, ex] = l.split('|');
  return { provider: 'demo', trackId: `nd-${i + 1}`, title, artist, album, duration: Number(sec), explicit: ex === '1' };
});

/** Offline catalogue: keeps search working without internet or when the online provider fails. */
export const demoMusic: MusicProvider = {
  name: 'demo',
  async search(q, limit) {
    const words = normalizeText(q).split(' ').filter(Boolean);
    if (!words.length) return [];
    return CATALOG.map((t) => {
      const title = normalizeText(t.title), all = `${title} ${normalizeText(t.artist)} ${normalizeText(t.album)}`;
      return { t, score: words.every((w) => all.includes(w)) ? (title.startsWith(words[0]) ? 2 : 1) : 0 };
    }).filter((x) => x.score).sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.t);
  },
  async get(id) {
    return CATALOG.find((t) => t.trackId === id) ?? null;
  },
};
