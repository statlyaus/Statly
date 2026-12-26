import { describe, expect, it } from 'vitest';

import { containsObjectionableWord } from './objectionableWords';

/** Slurs stay out of plain sight here too: samples are rot13. */
const decode = (rot13: string) =>
  rot13.replace(/[a-z]/gi, (letter) => {
    const base = letter <= 'Z' ? 65 : 97;
    return String.fromCharCode(((letter.charCodeAt(0) - base + 13) % 26) + base);
  });

describe('containsObjectionableWord', () => {
  it.each([
    ['a word on its own', 'jbt'],
    ['a word in a sentence', 'lbh qveol pbba, ybfr'],
    ['a plural', 'ybnq bs cbbsgref'],
    ['capitals', 'FUHG HC ERGNEQ'],
    ['drawn-out letters', 'avttttrrrrre'],
    ['drawn-out letters in a short word', 'jbbbbt'],
    ['lookalike digits', 'a1ttre'],
    ['lookalike digits at the end', 'avtt3e'],
    ['lookalike symbols', 'ergneq'.replace('n', '@')],
    ['a word spelt out', 'lbh a v t t r e'],
    ['a word split by dots', 'e.r.g.n.e.q'],
    ['a word split by a hyphen', 'snt-tbg'],
    ['a word joined to another', 'fnaqavttref'],
    ['a team name', 'Gur Snttbgf'],
    ['a trailing exclamation mark', 'xvxr!'],
    ['telling someone to harm themselves', 'whfg xvyy lbhefrys'],
    ['the short form of it', 'XLF'],
  ])('finds %s', (_label, sample) => {
    expect(containsObjectionableWord(decode(sample))).toBe(true);
  });

  it('finds a word written in full-width letters', () => {
    const fullWidth = [...decode('avttre')]
      .map((letter) => String.fromCharCode(letter.charCodeAt(0) + 0xfee0))
      .join('');
    expect(containsObjectionableWord(fullWidth)).toBe(true);
  });

  it.each([
    // AFL people, past and present.
    'Adam Cooney',
    'Chris Fagan',
    'Dyson Heppell',
    'Will Hoskin-Elliott',
    'Jason Akermanis',
    'Dick Reynolds',
    'Ben Cousins',
    'Brent Guerra',
    'Peter Dickson',
    'Tom Cockerell',
    'Steven Hiscock',
    'Jordan De Goey',
    'Nic Naitanui',
    'Sean Abbott',
    'Fagg',
    'Terry Wogan',
    'Mitch Hannan',
    'Eddie Mabo',
    'Paddy Dangerfield',
    // Suburbs, towns and countries.
    'Scunthorpe',
    'Cockburn Cobras',
    'Pakenham',
    'Coonabarabran',
    'Coonawarra',
    'Chinkapook',
    'Boonah',
    'Niger',
    'Nigeria',
    'Pakistan',
    'Japan',
    'Essendon',
    'Middlesex',
    // Ordinary words and phrases.
    'he sniggered',
    'raccoon',
    'niggardly free kicks',
    'spicy',
    'homogeneous',
    'spick and span',
    'a chink in their armour',
    'Maine Coon',
    'above',
    'the black and white Power forward line',
    'retardant',
    "don't kill yourself getting to the game",
    // Footy talk with numbers and letters.
    '900k for a ruck?',
    '$900k',
    '480 metres gained',
    'blood type AB0',
    'signed as FA9',
    'W W L W W',
    'groups A, B, O',
    // Swearing is allowed.
    'what a shit kick, you absolute bastard',
    'fuck me dead that was a goal',
    '',
  ])('leaves "%s" alone', (text) => {
    expect(containsObjectionableWord(text)).toBe(false);
  });

  // Time that grows with the square of the length would take most of a minute here.
  it.each([
    ['punctuation inside a word', `a${'/'.repeat(200_000)}a`],
    ['lookalikes before a word', `${'!'.repeat(200_000)}a`],
    ['one letter', 'n'.repeat(200_000)],
  ])('reads a long run of %s quickly', (_label, text) => {
    const started = performance.now();
    expect(containsObjectionableWord(text)).toBe(false);
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});
