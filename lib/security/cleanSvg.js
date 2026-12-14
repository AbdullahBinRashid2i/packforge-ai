// Turn SVG text into markup that is safe to put in the page with
// dangerouslySetInnerHTML. Die-cut SVGs can come from the die-cut API or the AI,
// so they are read as plain XML and everything that could run code or load
// something is dropped. Browser only; returns "" when it is not a valid SVG.
const DROP = "script, foreignObject, style, image, use, a, animate, animateMotion, animateTransform, set, iframe, embed, object";

export function cleanSvg(svgText) {
  if (typeof svgText !== "string" || typeof DOMParser === "undefined") return "";
  const match = svgText.match(/<svg[\s\S]*<\/svg>/i);
  if (!match) return "";
  const doc = new DOMParser().parseFromString(match[0], "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) return "";
  root.querySelectorAll(DROP).forEach((el) => el.remove());
  [root, ...root.querySelectorAll("*")].forEach((el) => {
    [...el.attributes].forEach((attr) => {
      const name = attr.name.toLowerCase();
      const value = attr.value.replace(/[\s\u0000-\u001f]/g, "").toLowerCase();
      if (name.startsWith("on") || ((name === "href" || name.endsWith(":href")) && !value.startsWith("#")) || value.includes("javascript:")) {
        el.removeAttribute(attr.name);
      }
    });
  });
  return new XMLSerializer().serializeToString(root);
}
