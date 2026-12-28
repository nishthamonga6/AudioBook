import { POWERS, type Feel, type Mood, type Power, type Segment } from "../types";
import { speech } from "./speech";

const words = (list: string) => new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, "giu");
type Strong = Exclude<Feel, "calm">;
/** What somebody feels, from the words of the line and the words around it. */
const WORDS: Record<Strong, RegExp> = {
  fear: words(
    "afraid|scared|terrif(?:y|ied|ying)|terror|fear(?:s|ed)?|frighten(?:ed|ing)?|panic(?:s|ked|king)?|horror|horrified|dread|petrified|froze|frozen|shak(?:e|es|ing)|shook|shaky|trembl(?:e|es|ed|ing)|run|hide|hiding|help me|heart (?:pounds?|pounded|hammers?|hammered|races?|raced)|hear my (?:own )?heart|(?:my|her|his) hands (?:are|were) cold|cold sweat|who['’]s there|kni(?:fe|ves)|he['’]s coming|they['’]re coming|don['’]t hurt|stay away|scream(?:s|ed|ing)?",
  ),
  anger: words(
    "ang(?:er|ry|rily)|furious(?:ly)?|fury|rag(?:e|es|ed|ing)|hat(?:e|es|ed)|shout(?:s|ed|ing)?|yell(?:s|ed|ing)?|roar(?:s|ed)?|snap(?:s|ped)|slam(?:s|med)?|how dare|lying|liars?|bastards?|bitch|filth|damn(?:ed)? you|fuck you|go to hell|get out|shut up|betray(?:s|ed|al)?|never forgive|break your|kill you|sold (?:me|us|him|her) out|traitors?|clench(?:es|ed) (?:my|his|her) (?:jaw|fists?)",
  ),
  harsh: words(
    "cold(?:ly)|harsh(?:ly)?|sneer(?:s|ed)?|smirk(?:s|ed)?|threat(?:en(?:s|ed)?)?|growl(?:s|ed)?|snarl(?:s|ed)?|hiss(?:es|ed)?|spat|spits|orders?|ordered|commands?|commanded|demand(?:s|ed)?|obey|on your knees|don['’]t make me|last (?:chance|warning)|you(?:['’]ll| will) (?:regret|pay|answer for)|do as (?:i|you)|contempt|cruel(?:ly)?|merciless|only business",
  ),
  sad: words(
    "sad(?:ly|ness)?|tears?|cry|cries|crying|cried like|sob(?:s|bed|bing)?|weep(?:s|ing)?|wept|grief|griev(?:e|es|ed|ing)|mourn(?:s|ed|ing)?|graves?|funeral|heartbroken|heartbreak|broken|miss(?:es|ed)? (?:him|her|them|you)|lost (?:him|her|them|you)|(?:he|she|they)(?:['’]s| was| is| were)? gone|never (?:hear|see|hold|touch) (?:him|her|them|you)|lonel(?:y|iness)|goodbye|sorrow|i['’]m (?:so )?sorry|sorry for your loss|died|dead",
  ),
  joy: words(
    "laugh(?:s|ed|ing|ter)?|giggl(?:e|es|ed|ing)|grin(?:s|ned|ning)?|smil(?:e|es|ed|ing)|happy|happily|happiness|joy(?:ful)?|delight(?:ed)?|excited(?:ly)?|cheer(?:s|ed|ful)?|wonderful|amazing|alive|we did it|we won|thank god|hooray|yay|teas(?:es|ed)|chuckl(?:e|es|ed)|going to (?:be fine|be okay|live)|you idiot",
  ),
  tender: words(
    "lov(?:e|es|ed|ing)|darling|sweetheart|beloved|tender(?:ly|ness)?|gentl(?:e|y)|soft(?:ly)?|kiss(?:es|ed)? (?:his|her|my) (?:hair|forehead|cheek|hand)|embrac(?:e|es|ed)|ador(?:e|es|ed)|hold(?:s)? (?:me|him|her)|held (?:me|him|her)|murmur(?:s|ed)?|cherish(?:ed)?|marry me|lay still",
  ),
  desire: words(
    "want you|need you|desire|naked|moan(?:s|ed|ing)?|gasp(?:s|ed)?|breathless(?:ly)?|bare skin|undress(?:es|ed)?|unbutton(?:s|ed)?|caress(?:es|ed)?|arous(?:ed|al)|thrust(?:s|ing)?|straddl(?:e|es|ed)|orgasm\\w*|don['’]t stop|nipples?|cock|pussy|clit|aching|lips|you['’]re mine",
  ),
  urgent: words(
    "hurry|quick(?:ly)?|now!|move!|go!|gunshots?|shots?|fir(?:e|ed|ing)|explo(?:de|des|ded|sion)|crash(?:es|ed)?|sprint(?:s|ed)?|race[sd]?|chas(?:e|ed|ing)|fight(?:s|ing)?|fought|punch(?:es|ed)?|hit him|hit her|kick(?:s|ed)?|blood|attack(?:s|ed)?|burst(?:s)?|look out|watch out",
  ),
  tense: words(
    "shadows?|dark(?:ness)?|silen(?:ce|t)|footsteps|creak(?:s|ed|ing)?|whisper(?:s|ed)?|danger(?:ous)?|locked|suddenly|behind (?:me|him|her|them|the door)|strangers?|secrets?|guns?|hold(?:s|ing)? (?:my|his|her) breath|held (?:my|his|her) breath|watching|something moved|waits?|waited",
  ),
};
const FEELS = Object.keys(WORDS) as Strong[]; // the earlier one wins a tie
/** What a line without any telling words borrows from the scene around it. */
const OF_MOOD: Record<Mood, Feel> = { neutral: "calm", romantic: "tender", sensual: "desire", suspense: "tense", dramatic: "calm" };

type Line = Pick<Segment, "text" | "paragraph" | "mood">;
/** A feeling and its strength for every line. Used without AI, and wherever an AI leaves a gap. */
export function feelings(lines: Line[]): { feel: Feel; power: Power }[] {
  const spoken = speech(lines);
  const own = lines.map(({ text }) => FEELS.map((f) => text.match(WORDS[f])?.length ?? 0));
  return lines.map((line, i) => {
    const score = own[i].map((n) => n * 1.2);
    const add = (k: number, weight: number) => own[k]?.forEach((n, f) => { score[f] += Math.min(2, n) * weight; });
    for (const step of [-1, 1]) {
      const near = lines[i + step];
      if (!near) continue;
      // “…,” she sobbed: the words next to a quote say how it sounds. A neighbouring paragraph only colours it.
      if (near.paragraph === line.paragraph) add(i + step, spoken[i] && !spoken[i + step] ? 1.1 : 0.6);
      else if (step < 0) add(i + step, 0.3);
    }
    const shout = /!["”’]?$/.test(line.text) || /!/.test(line.text);
    if (shout) for (const f of ["anger", "joy", "fear", "urgent"] as const) if (score[FEELS.indexOf(f)] > 0) score[FEELS.indexOf(f)] += 0.5;
    // Inside a love scene, gasps and trembling are not fear, and a growl is not a threat.
    if (line.mood === "sensual") {
      for (const f of ["fear", "harsh", "urgent", "tense"] as const) score[FEELS.indexOf(f)] *= 0.25;
      score[FEELS.indexOf("desire")] += 0.8;
    }
    const best = Math.max(...score);
    if (best < 0.8) return { feel: OF_MOOD[line.mood], power: 1 };
    const power = Math.min(3, Math.max(1, Math.floor(best / 1.2) + (shout ? 1 : 0))) as Power;
    return { feel: FEELS[score.indexOf(best)], power };
  });
}

/** Fills in what is missing, for chapters from before lines had a feeling. */
export function withFeelings(segments: Segment[]): Segment[] {
  if (segments.every((s) => s.feel)) return segments;
  const found = feelings(segments);
  return segments.map((s, i) => (s.feel ? s : { ...s, ...found[i] }));
}
export const isPower = (n: unknown): n is Power => POWERS.includes(n as Power);
