// A Facebook caption made only from words on the poster (text) and on the
// front of the pack (frontText, see getBoxFaces), so it never adds a claim.
const clean = (s) => String(s || "").replace(/["“”]/g, "").replace(/\s+/g, " ").trim();

export function captionFromPoster(text = {}, frontText = []) {
  const headline = clean(text.headline);
  const brand = clean(text.brand);
  const seen = [headline, brand].map((s) => s.toLowerCase());
  const label = frontText.map(clean).filter((s) => {
    const key = s.toLowerCase();
    if (s.length < 2 || seen.includes(key)) return false;
    seen.push(key);
    return true;
  });
  const named = brand && !headline.toLowerCase().includes(brand.toLowerCase()) ? `${headline} by ${brand}` : headline;
  return [
    [clean(text.kicker), named],
    [label.join(" · ")],
    [clean(text.offer), clean(text.cta)],
  ].map((lines) => lines.filter(Boolean).join("\n")).filter(Boolean).join("\n\n");
}
