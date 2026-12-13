// Small text rules shared by the AI plan, the pack layouts and the poster.

// "NET WT" is only for things sold by weight. Drinks and other liquids are sold
// by volume ("500 ML"), and some packs by count ("20 TEA BAGS").
export function netLabel(value, fallback = "250g") {
  const bare = (v) => String(v || "").replace(/^\s*net\s*(?:wt|weight|vol|volume|contents?)?\b[.:]?\s*/i, "").trim();
  const amount = bare(value) || bare(fallback);
  if (/\d\s*(?:ml|cl|dl|l|lt|ltr|lit(?:re|er)s?|millilit(?:re|er)s?|fl\.?\s*oz)\b/i.test(amount)) return amount;
  if (/\d\s*(?:mg|g|gm|gms|gr|grams?|kg|kgs|kilos?|kilograms?|oz|ounces?|lbs?|pounds?)\b/i.test(amount)) return `NET WT ${amount}`;
  return amount;
}

// Names come back from the AI as "Sunny Orange" with the quote marks included.
// Apostrophes inside a name (Mama's) stay.
export function stripQuotes(value) {
  return String(value || "")
    .replace(/["\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, "")
    .trim()
    .replace(/^['\u2018\u2019](.*)['\u2018\u2019]$/, "$1")
    .trim();
}
