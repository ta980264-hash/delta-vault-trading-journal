import type { MistakeTag } from "@/lib/trades";

type Translate = (english: string, burmese: string) => string;

export function mistakeTagLabel(tag: MistakeTag, t: Translate): string {
  if (tag === "fomo") return "FOMO";
  if (tag === "revenge") return t("Revenge trading", "Revenge trading");
  if (tag === "moved_sl") return t("Moved SL", "SL ရွှေ့ခဲ့သည်");
  if (tag === "early_exit") return t("Early exit", "စောစွာထွက်ခဲ့သည်");
  if (tag === "overlot") return t("Overlot", "Size ကြီးလွန်းသည်");
  return t("News", "News");
}
