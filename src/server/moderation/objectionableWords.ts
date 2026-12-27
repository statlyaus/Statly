/**
 * Words nobody may post or put in a team name: slurs, and telling someone to harm themselves.
 * Ordinary swearing is allowed; this is footy banter.
 *
 * The lists are rot13, so that reading the code, a search or a diff does not put slurs on screen. To
 * add a word, encode it (`echo word | tr a-z n-za-m`), and add a clean name that looks like it to the
 * test. `WORDS` match a whole word or its plural; `INSIDE_WORDS` also match inside a longer word.
 */
const WORDS = decode(
  'avt avtabt pbba obbat nob yhoen jbt tbyyvjbt qntb tbbx puvax cnxv wnc fcvp fcvpx xvxr urro ' +
    'enturnq gbjryurnq jrgonpx ornare wvtnobb cvpxnavaal qnexvr qnexl xnssve tlccb cvxrl snt ubzb ' +
    'genaal genaavr furznyr cbbsgre ergneq ergneqrq fcnfgvp fcnm fcnmm xlf'
).split(' ');

const INSIDE_WORDS = decode('avttre avttn snttbg').split(' ');
const ALLOWED_LONGER_WORDS = new RegExp(decode('favttre|avttneq'), 'g');

const PHRASES = new RegExp(
  decode(
    ' (?:(?<! (?:abg|g) )(?:xvyy|unat|arpx) lbhefrys|avt abt|cbepu zbaxrl|fvrt urvy|urvy uvgyre|tnf gur wrjf) '
  )
);

/** Everyday phrases that hold one of the words innocently, taken out before the words are looked for. */
const ALLOWED_PHRASES = new RegExp(
  decode(
    ' (?:fcvpx? (?:naq|a) fcna|puvaxf? va (?:gur|gurve|uvf|ure|bhe|lbhe|vgf|zl)|znvar pbbaf?|xnssve yvzrf?|ubzb (?:fncvraf|rerpghf))(?= )'
  ),
  'g'
);

/** Shorter words match only as typed: AB0, FA9 and 480 are ordinary text in a footy league. */
const SHORTEST_DISGUISED_WORD = 4;

const LOOKALIKES: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '6': 'g',
  '7': 't',
  '9': 'g',
  '@': 'a',
  $: 's',
  '!': 'i',
  '|': 'i',
};

const wordPattern = (words: string[]) =>
  new RegExp(`^(?:${words.map(stretchable).join('|')})(?:s|z|es)?$`);
const ANY_WORD = wordPattern(WORDS);
const LONG_WORD = wordPattern(WORDS.filter((word) => word.length >= SHORTEST_DISGUISED_WORD));
const INSIDE_WORD = new RegExp(INSIDE_WORDS.map(stretchable).join('|'));

export function containsObjectionableWord(text: string): boolean {
  const plain = text
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .toLowerCase();
  const words = ` ${plain.split(/[^a-z0-9]+/).join(' ')} `.replace(ALLOWED_PHRASES, ' ');
  if (PHRASES.test(words)) return true;
  if (words.split(' ').some((word) => ANY_WORD.test(word) || hasInsideWord(word))) return true;
  return disguisedWords(plain).some((word) => LONG_WORD.test(word) || hasInsideWord(word));
}

/** Long runs are cut to three first, which means the same here and keeps the search quick. */
function hasInsideWord(word: string): boolean {
  const short = word.replace(/(.)\1{3,}/g, '$1$1$1');
  return INSIDE_WORD.test(short.replace(ALLOWED_LONGER_WORDS, ''));
}

/** Words written with lookalike characters, split by punctuation, or spelt out letter by letter. */
function disguisedWords(plain: string): string[] {
  const chunks = plain
    .split(/\s+/)
    .map((chunk) => chunk.match(/[a-z0-9@$!|](?:.*[a-z0-9])?/)?.[0] ?? '');
  const spelled = ` ${plain.split(/[^a-z0-9]+/).join(' ')} `
    .match(/(?<= )(?:[a-z0-9] ){4,}/g)
    ?.map((run) => run.replaceAll(' ', ''));
  // A chunk of plain letters was already read as an ordinary word.
  const disguised = [...chunks, ...chunks.flatMap((chunk) => chunk.split(/[^a-z0-9@$!|]+/))].filter(
    (word) => /[^a-z]/.test(word) && (word.match(/[a-z]/g)?.length ?? 0) * 2 >= word.length
  );
  return [...disguised, ...(spelled ?? [])].map((word) =>
    word.replace(/[^a-z]/g, (character) => LOOKALIKES[character] ?? '')
  );
}

/**
 * Lets letters be drawn out: "wooord". A letter written once matches once or three times and more,
 * never twice, because a doubled letter often makes a real surname.
 */
function stretchable(word: string): string {
  return word.replace(/(.)\1*/g, (run, letter: string) =>
    run.length > 1 ? `${letter}{${run.length},}` : `${letter}(?:${letter}{2,})?`
  );
}

function decode(rot13: string): string {
  return rot13.replace(/[a-z]/g, (letter) =>
    String.fromCharCode(((letter.charCodeAt(0) - 97 + 13) % 26) + 97)
  );
}
