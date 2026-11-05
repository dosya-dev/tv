// One import per shipped language. English is the source and fallback.
import type { Locale } from "../locales";
import en from "./en.json";
import tr from "./tr.json";
import de from "./de.json";
import fr from "./fr.json";
import fr_CA from "./fr-CA.json";
import es from "./es.json";
import es_419 from "./es-419.json";
import it from "./it.json";
import pl from "./pl.json";
import pt_BR from "./pt-BR.json";
import pt_PT from "./pt-PT.json";
import nl from "./nl.json";
import sv from "./sv.json";
import da from "./da.json";
import nb from "./nb.json";
import fi from "./fi.json";
import cs from "./cs.json";
import ro from "./ro.json";
import hu from "./hu.json";
import el from "./el.json";
import id from "./id.json";
import vi from "./vi.json";
import bg from "./bg.json";
import sk from "./sk.json";
import et from "./et.json";
import zh_Hans from "./zh-Hans.json";
import zh_Hant from "./zh-Hant.json";
import sl from "./sl.json";
import th from "./th.json";
import hr from "./hr.json";
import lv from "./lv.json";
import lt from "./lt.json";
import uk from "./uk.json";
import sr from "./sr.json";
import ru from "./ru.json";
import ja from "./ja.json";
import ko from "./ko.json";
import ar from "./ar.json";
import he from "./he.json";
import fa from "./fa.json";

export const MESSAGES: Record<Locale, Record<string, string>> = {
  en,
  tr,
  de,
  fr,
  "fr-CA": fr_CA,
  es,
  "es-419": es_419,
  it,
  pl,
  "pt-BR": pt_BR,
  "pt-PT": pt_PT,
  nl,
  sv,
  da,
  nb,
  fi,
  cs,
  ro,
  hu,
  el,
  id,
  vi,
  bg,
  sk,
  et,
  "zh-Hans": zh_Hans,
  "zh-Hant": zh_Hant,
  sl,
  th,
  hr,
  lv,
  lt,
  uk,
  sr,
  ru,
  ja,
  ko,
  ar,
  he,
  fa,
};
