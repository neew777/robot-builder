// "Where should I go?" in words, Arabic or English. Deliberately a small,
// readable parser rather than a model call: it has to work with no network and
// answer in the language it was spoken to.
import type { RoomObject } from './room';
import { spotFor } from './worldSpots';

export interface PlaceInstruction {
  place: string;
  target: { x: number; y: number };
  arabic: boolean;
  reply: string;
}

const ARABIC = /[\u0600-\u06FF]/;

const PLACE_WORDS: Array<{ test: RegExp; place: string; ar: string; en: string }> = [
  { test: /ترابيزة|طربيزة|طاولة|table/i, place: 'table', ar: 'الترابيزة', en: 'the table' },
  { test: /كرتون|كراتين|صندوق|crate|box/i, place: 'crate', ar: 'الصندوق', en: 'the crate' },
  { test: /ركن|كورنر|corner/i, place: 'corner', ar: 'الركن', en: 'the corner' },
  { test: /البيت|البداية|home|start/i, place: 'home', ar: 'البيت', en: 'home' },
];

const MOVE = /روح|اذهب|إذهب|امشي|تحرك|وصلني|خذني|go|walk|move|head|get to|take me/i;

export function parseInstruction(text: string, room: RoomObject[]): PlaceInstruction | null {
  const arabic = ARABIC.test(text);
  const placeWord = PLACE_WORDS.find((entry) => entry.test.test(text));
  if (!placeWord) return null;
  if (!MOVE.test(text) && !arabic) return null;

  const item = room.find((entry) => entry.kind !== 'floor' && entry.name.toLowerCase().includes(placeWord.place));
  const place = item ? item.name : placeWord.place;
  const target = spotFor(room, place);
  const distance = Math.hypot(target.x, target.y);

  // Honest on purpose: the route is planned around furniture, but the walk does
  // not always follow it, so the robot says it will try rather than that it will.
  const reply = arabic
    ? `ماشي، رايح على ${placeWord.ar}. المسافة ${distance.toFixed(1)} متر. هحاول أعدّي أي حاجة في السكة، ولو اتعوقت هقولك.`
    : `On my way to ${placeWord.en}: ${distance.toFixed(1)} m. I will try to get round anything in the way, and I will tell you if I get stuck.`;

  return { place, target, arabic, reply };
}

/**
 * What to say when the words do not name a place. The room panel used to fall
 * back to the corner here, which sent the robot somewhere the user never asked
 * for and gave no sign that anything had gone wrong.
 */
export function unknownReply(text: string): string {
  return ARABIC.test(text)
    ? 'مش فاهم المكان. قولي «روح للترابيزة» أو «روح للصندوق» أو «روح للركن».'
    : 'I did not catch the place. Try "go to the table", "go to the crate" or "go to the corner".';
}
