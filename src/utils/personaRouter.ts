import type { PersonaId } from '../types/maya';

interface PersonaMatchRule {
  id: PersonaId;
  aliases: string[];
}

const PERSONA_RULES: PersonaMatchRule[] = [
  {
    id: 'jarvis',
    aliases: [
      'jarvis',
      'zarvis',
      'jarvish',
      'জার্ভিস',
      'জারভিস',
      'জার্বিস',
      'জার্ভিশ',
      'জার্বিশ',
      'যারভিস',
    ],
  },
  {
    id: 'friday',
    aliases: [
      'friday',
      'fraydy',
      'frida',
      'ফ্রাইডে',
      'ফ্রাইডি',
      'ফ্রাইডেই',
      'ফ্রাই ডে',
    ],
  },
  {
    id: 'venom',
    aliases: ['venom', 'venam', 'ভেনম', 'ভেনাম', 'ভেনোম', 'ভেনম্'],
  },
  {
    id: 'ultron',
    aliases: ['ultron', 'altron', 'আল্ট্রন', 'আলট্রন', 'উল্ট্রন', 'আল্ট্রোন', 'ওল্ট্রন'],
  },
  {
    id: 'maya',
    aliases: ['zara', 'maya', 'jara', 'জারা', 'মায়া', 'মায়া', 'যারা'],
  },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface AddressedPersonaResult {
  personaId: PersonaId;
  strippedText: string;
  onlyNameCalled: boolean;
}

/**
 * Detects when the user calls Zara, Jarvis, Friday, Venom, or Ultron by name
 * (e.g. "Hey Jarvis, open settings", "Friday check my tasks", "জার্ভিসকে অন করো", "change assistant to Ultron")
 * so the UI & AI switch immediately with zero clicks and answer in that assistant's persona.
 */
export function detectAddressedPersona(rawText: string): AddressedPersonaResult | null {
  const text = rawText.trim();
  if (!text) return null;

  const allAliases = PERSONA_RULES.flatMap((r) =>
    r.aliases.map((alias) => ({ id: r.id, alias }))
  ).sort((a, b) => b.alias.length - a.alias.length);

  const aliasAlternation = allAliases.map((a) => escapeRegex(a.alias)).join('|');

  // 1. Direct name / wake call at the start of utterance:
  //    "Hey Jarvis, ...", "Ok Friday ...", "Jarvis!", "জার্ভিস ক্যালকুলেটর খোলো"
  const wakePrefixRegex = new RegExp(
    `^(?:(?:hey|hi|hello|ok|okay|yo|listen|ei|ohe|এই|ওহে|হ্যালো|হেই)\\s+)?(${aliasAlternation})(?:কে|রে|ের)?(?:[\\s,.:!?-]+|$)`,
    'i'
  );
  const startMatch = text.match(wakePrefixRegex);
  if (startMatch && startMatch[1]) {
    const matchedAlias = startMatch[1].toLowerCase();
    const rule = allAliases.find((a) => a.alias.toLowerCase() === matchedAlias);
    if (rule) {
      const remainder = text.slice(startMatch[0].length).trim();
      const pureSwitchVerb =
        /^(?:কে\s*)?(?:ডাকো|অন\s*করো|চালু\s*করো|অ্যাক্টিভ\s*করো|দাও|আসো|বলো|আসুন|on\s*koro|chalu\s*koro|active\s*koro|dao|aso|please|pls)$/i.test(
          remainder
        );
      return {
        personaId: rule.id,
        strippedText: pureSwitchVerb ? '' : remainder,
        onlyNameCalled: remainder.length === 0 || pureSwitchVerb,
      };
    }
  }

  // 2. Explicit English switch/summon phrase anywhere in message:
  //    "switch assistant to jarvis", "change to friday", "talk with venom", "give me ultron"
  const switchRegex = new RegExp(
    `(?:switch(?:\\s+assistant)?\\s+to|change(?:\\s+assistant)?\\s+to|activate|call|summon|talk\\s+(?:with|to)|speak\\s+(?:with|to)|bring\\s+in|give\\s+me|put\\s+on)\\s+(${aliasAlternation})(?:[\\s,.:!?-]+|$)`,
    'i'
  );
  const switchMatch = text.match(switchRegex);
  if (switchMatch && switchMatch[1]) {
    const matchedAlias = switchMatch[1].toLowerCase();
    const rule = allAliases.find((a) => a.alias.toLowerCase() === matchedAlias);
    if (rule) {
      const remainder = text.replace(switchMatch[0], ' ').trim();
      return {
        personaId: rule.id,
        strippedText: remainder,
        onlyNameCalled: remainder.length === 0,
      };
    }
  }

  // 3. Bengali / Banglish SOV switch phrases anywhere in message:
  //    "অ্যাসিস্ট্যান্ট চেঞ্জ করে জার্ভিস দাও", "একটু ভেনমকে ডাকো", "ফ্রাইডে অন করো", "jarvis ke on koro"
  const sovRegex = new RegExp(
    `(${aliasAlternation})(?:কে|রে|ের|ে|টা)?\\s*(?:কে\\s*)?(?:ডাকো|অন\\s*করো|চালু\\s*করো|অ্যাক্টিভ\\s*করো|সেট\\s*করো|করো|দাও|আনো|আসো|সাথে\\s*কথা|এর\\s*সাথে|on\\s*koro|chalu\\s*koro|active\\s*koro|set\\s*koro|koro|dao|aso|sathe\\s*kotha)`,
    'i'
  );
  const sovMatch = text.match(sovRegex);
  if (sovMatch && sovMatch[1]) {
    const matchedAlias = sovMatch[1].toLowerCase();
    const rule = allAliases.find((a) => a.alias.toLowerCase() === matchedAlias);
    if (rule) {
      return {
        personaId: rule.id,
        strippedText: text,
        onlyNameCalled: true,
      };
    }
  }

  return null;
}

const CORE_CYCLE: PersonaId[] = ['maya', 'jarvis', 'friday', 'venom', 'ultron'];

/**
 * Detects generic requests to cycle/switch to another assistant without naming one
 * (e.g. "অ্যাসিস্ট্যান্ট চেঞ্জ করো", "assistant change koro", "change assistant", "next assistant").
 */
export function detectGenericAssistantCycle(
  rawText: string,
  currentPersona: PersonaId
): PersonaId | null {
  const t = rawText.trim();
  if (!t) return null;
  if (detectAddressedPersona(t)) return null;
  const genericRx =
    /(?:change\s+(?:the\s+)?assistant|switch\s+(?:the\s+)?assistant|next\s+assistant|switch\s+persona|change\s+persona|assistant\s+change|অ্যাসিস্ট্যান্ট\s*(?:চেঞ্জ|পরিবর্তন|বদলাও|সুইচ)|অন্য\s*অ্যাসিস্ট্যান্ট|পরের\s*অ্যাসিস্ট্যান্ট)/i;
  if (!genericRx.test(t)) return null;
  const idx = CORE_CYCLE.indexOf(currentPersona);
  return CORE_CYCLE[(idx + 1) % CORE_CYCLE.length];
}

