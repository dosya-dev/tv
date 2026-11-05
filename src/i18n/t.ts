import { parseIcu, renderIcu, type IcuNode } from "./icu";
import { intlTag, localeDir, type Locale } from "./locales";
import { MESSAGES } from "./messages";
import type { MessageKey } from "./keys";

/**
 * The pure half of the translator (no native modules), so core code and its
 * unit tests can use it. index.ts adds choosing and starting a language.
 */

let locale: Locale = "en";
let messages: Record<string, string> = MESSAGES.en;
const parsed = new Map<string, IcuNode[] | null>();
/** tvOS Hermes may lack parts of Intl: never let formatting stop the app. */
interface NumberFormatter {
  format(n: number): string;
}
export function numberFormat(tag: string | undefined, opts?: Intl.NumberFormatOptions): NumberFormatter {
  try {
    return new Intl.NumberFormat(tag, opts);
  } catch {
    const digits = opts?.maximumFractionDigits;
    return { format: (n) => (digits === undefined ? String(n) : n.toFixed(digits)) };
  }
}
function pluralRules(tag: string): Intl.PluralRules {
  try {
    return new Intl.PluralRules(tag);
  } catch {
    return { select: (n: number) => (n === 1 ? "one" : "other") } as Intl.PluralRules;
  }
}

let rules = pluralRules("en");
let nf: NumberFormatter = numberFormat(undefined);

export function setLocale(l: Locale) {
  locale = l;
  messages = MESSAGES[l] ?? MESSAGES.en;
  parsed.clear();
  rules = pluralRules(l);
  nf = numberFormat(intlTag(l));
}

export function currentLocale(): Locale {
  return locale;
}

/** The Intl tag for dates and numbers (undefined = the TV's own format, for English). */
export function intlLocale(): string | undefined {
  return intlTag(locale);
}

export function isRtl(): boolean {
  return localeDir(locale) === "rtl";
}

/** A translated message; English when the language lacks the key. */
export function t(key: MessageKey, values: Record<string, string | number> = {}): string {
  let nodes = parsed.get(key);
  if (nodes === undefined) {
    const en = MESSAGES.en[key] ?? key;
    try {
      nodes = parseIcu(messages[key] ?? en);
    } catch {
      try {
        nodes = parseIcu(en);
      } catch {
        nodes = null;
      }
    }
    parsed.set(key, nodes);
  }
  if (!nodes) return MESSAGES.en[key] ?? key;
  return renderIcu(nodes, values, rules, nf as Intl.NumberFormat);
}

/**
 * A message split around one placeholder, for a sentence with a styled part
 * ("or go to **dosya.dev/tv** on any device"): [before, after], in the
 * language's own word order.
 */
export function tAround(key: MessageKey, slot: string, values: Record<string, string | number> = {}): [string, string] {
  const MARK = "\u0001";
  const s = t(key, { ...values, [slot]: MARK });
  const i = s.indexOf(MARK);
  return i < 0 ? [s, ""] : [s.slice(0, i), s.slice(i + 1)];
}
