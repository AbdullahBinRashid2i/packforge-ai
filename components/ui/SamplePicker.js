"use client";

// Ready-made logos and product pictures, so anyone can test a design
// without their own files. Picking one goes through the same take(file)
// as an upload (same checks, same logo clean-up).
export const SAMPLE_LOGOS = [
  { src: "/samples/logos/nordcrest-coffee.png", name: "Nordcrest Coffee" },
  { src: "/samples/logos/cocoa-lune.png", name: "Cocoa Lune" },
  { src: "/samples/logos/hearth-and-grain.png", name: "Hearth & Grain" },
  { src: "/samples/logos/palmyra-dates.png", name: "Palmyra Dates" },
  { src: "/samples/logos/saffra-spice.png", name: "Saffra Spice" },
  { src: "/samples/logos/sundial-citrus.png", name: "Sundial Citrus" },
  { src: "/samples/logos/bramble-and-bee.png", name: "Bramble & Bee" },
  { src: "/samples/logos/mistleaf-tea.png", name: "Mistleaf Tea" },
];

// No sample product photos for now (new ones will be added later).
export const SAMPLE_PRODUCTS = [];

async function sampleToFile({ src, name }) {
  const res = await fetch(src);
  if (!res.ok) throw new Error("sample missing");
  const blob = await res.blob();
  return new File([blob], `${name} (sample)${src.slice(src.lastIndexOf("."))}`, { type: blob.type });
}

/**
 * kind: "logo" | "product". take: the slot's take(file) from useImageTake.
 * onAiMakes: optional, shows an "AI makes it" tile that clears the slot
 * (with no picture the AI draws the product itself).
 */
export default function SamplePicker({ kind, take, onError, onAiMakes, aiSelected = false, compact = false }) {
  const list = kind === "logo" ? SAMPLE_LOGOS : SAMPLE_PRODUCTS;
  const box = compact ? "h-9 w-9 rounded-lg" : "h-10 w-10 rounded-xl";

  const pick = async (s) => {
    try {
      await take(await sampleToFile(s));
    } catch {
      onError?.("Could not load that sample. Please try another one.");
    }
  };

  return (
    <div className={compact ? "space-y-1" : "space-y-1.5"}>
      <p className={`${compact ? "text-[10px]" : "text-xs"} font-semibold text-ink/50`}>
        {kind === "logo" ? "No logo? Try a sample:" : list.length ? "No photo? Try a sample, or let the AI make one:" : "No photo? Let the AI make one:"}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {onAiMakes && (
          <button
            type="button"
            onClick={onAiMakes}
            aria-pressed={aiSelected}
            title="No picture: the AI creates the product image for you"
            className={`${box} flex shrink-0 items-center justify-center border text-center font-bold leading-tight cursor-pointer ${
              compact ? "text-[8px]" : "text-[9px]"
            } ${aiSelected ? "border-primary bg-primary/10 text-primary" : "border-primary/15 bg-white text-ink/70 hover:border-primary"}`}
          >
            AI makes it
          </button>
        )}
        {list.map((s) => (
          <button
            key={s.src}
            type="button"
            onClick={() => pick(s)}
            title={`Use sample: ${s.name}`}
            aria-label={`Use sample ${kind}: ${s.name}`}
            className={`${box} shrink-0 overflow-hidden border border-primary/15 bg-white p-1.5 hover:border-primary cursor-pointer`}
          >
            <img src={s.src} alt="" className="h-full w-full object-contain" />
          </button>
        ))}
      </div>
    </div>
  );
}
