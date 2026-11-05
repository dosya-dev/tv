import { afterEach, describe, expect, it } from "vitest";
import { parseIcu, type IcuNode } from "../icu";
import { MESSAGES } from "../messages";
import { setLocale, t, tAround } from "../t";

afterEach(() => setLocale("en"));

describe("t", () => {
  it("formats plurals in English", () => {
    expect(t("count.photos", { count: 1 })).toBe("1 photo");
    expect(t("count.photos", { count: 3 })).toBe("3 photos");
  });

  it("falls back to English for a key the language lacks", () => {
    const tr = MESSAGES.tr as Record<string, string>;
    const saved = tr["nav.home"];
    delete tr["nav.home"];
    setLocale("tr");
    expect(t("nav.home")).toBe("Home");
    if (saved !== undefined) tr["nav.home"] = saved;
  });

  it("splits a sentence around its styled part", () => {
    expect(tAround("signin.step1.orGoTo", "host")).toEqual(["or go to ", " on any device"]);
  });

  it("every translated message keeps the English placeholders", () => {
    const en = MESSAGES.en;
    const names = (s: string) => {
      const out: string[] = [];
      const walk = (nodes: IcuNode[]) => {
        for (const n of nodes) {
          if (typeof n === "string" || n.type === "pound") continue;
          out.push(n.name);
          if (n.type !== "arg") Object.values(n.options).forEach(walk);
        }
      };
      walk(parseIcu(s));
      return out;
    };
    for (const [locale, msgs] of Object.entries(MESSAGES)) {
      for (const [key, value] of Object.entries(msgs)) {
        expect(en[key], `${locale} has unknown key ${key}`).toBeDefined();
        expect(new Set(names(value)), `${locale} ${key}`).toEqual(new Set(names(en[key] ?? "")));
      }
    }
  });
});
