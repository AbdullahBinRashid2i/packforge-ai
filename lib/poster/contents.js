// What is inside a bottle or jar, guessed from the product words.
// Used by the AI poster prompt (words) and the 3D layout (liquid colour).
const CONTENTS = [
  [/lemon|lemonade|limonata|lime/, "cloudy pale yellow lemon juice (or sparkling lemonade with fine bubbles), with a few tiny pulp bits", "#F3E27A"],
  [/orange|citrus|mandarin/, "bright orange juice with natural pulp", "#F59A1E"],
  [/mango/, "thick golden mango juice", "#F7B12A"],
  [/apple|cider/, "clear golden apple juice", "#E8B44A"],
  [/grape|wine/, "deep purple-red grape juice", "#5E1A3A"],
  [/pomegranate|cherry|berry|strawberr|raspberr|cranberr/, "rich ruby-red berry juice", "#B3123A"],
  [/cola|root beer/, "dark fizzy cola with rising bubbles", "#3A1A0C"],
  [/sparkling|soda water|tonic/, "clear sparkling water with fine rising bubbles", "#EAF4F6"],
  [/water|mineral|spring/, "crystal clear still water", "#EAF4F6"],
  [/milk|dairy|lassi|yog/, "white creamy milk, opaque, coating the glass slightly", "#F7F4EC"],
  [/coffee|espresso|latte|cold brew/, "dark brown cold-brew coffee", "#3B2112"],
  [/matcha/, "bright green matcha drink", "#8DB33A"],
  [/\btea\b|iced tea/, "clear amber iced tea", "#B0601C"],
  [/honey/, "thick golden honey, glowing amber in the light, with a slow drip mark", "#E09A1A"],
  [/olive|\boil\b/, "clear golden-green olive oil", "#B9A22A"],
  [/chili|chilli|hot sauce|sriracha/, "deep red chili sauce or chili oil with flakes", "#B4200F"],
  [/ketchup|tomato/, "rich red tomato ketchup", "#B0170E"],
  [/jam|marmalade|preserve/, "glossy fruit jam with visible fruit pieces", "#9E1430"],
  [/pickle|achar/, "pickles in their brine with spices", "#9AA03A"],
  [/peanut|nut butter|almond butter/, "smooth nut butter", "#B57A3A"],
  [/chocolate|cocoa|nutella/, "glossy chocolate spread", "#4A2414"],
  [/vinegar/, "clear amber vinegar", "#C7862E"],
  [/syrup|maple/, "thick amber syrup", "#A9541A"],
  [/shampoo|lotion|cream|serum|beauty/, "smooth cosmetic product in a matching colour", null],
  [/energy|sport|isotonic/, "bright clear energy drink with a few bubbles", "#C8E64A"],
  [/soda|fizzy/, "fizzy soft drink with rising bubbles, in a colour that matches the label", null],
  [/juice/, "fresh fruit juice in a colour that matches the label", null],
];

// p = { kind, name, brand, userPrompt, tagline, flavors, about, ingredients, theme }
// Returns { words, color } (color is null when the design colour should be used).
export function guessContents(p = {}) {
  // The product name counts most, then the user's words, then the rest
  const sources = [p.name, p.brand, p.userPrompt, p.tagline, p.flavors, p.about, p.ingredients, p.theme];
  for (const src of sources) {
    const words = String(src || "").toLowerCase();
    if (!words) continue;
    for (const [re, what, color] of CONTENTS) if (re.test(words)) return { words: what, color };
  }
  if (p.kind === "jar") return { words: "the product itself, in a colour and texture that match the label design", color: null };
  return { words: "a drink whose colour matches the label design and the product name", color: null };
}
