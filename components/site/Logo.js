import Link from "next/link";

// PackForge logo: the folded-ribbon "PF" mark + the name.
// The same drawing is the browser tab icon (app/icon.svg and app/apple-icon.png).
// dark: for dark backgrounds, where the black ribbon becomes cream so it stays visible.
export function LogoMark({ dark = false, className = "h-8 w-auto" }) {
  const ink = dark ? "#F7F4EE" : "#1B2027";
  const inkFold = dark ? "#CFC8BB" : "#0D1116";
  return (
    <svg viewBox="40 40 1264 1089" className={className} aria-hidden="true">
      {/* P: stem, top ribbon, bowl */}
      <path fill="#E25E37" d="M49 400C60 320 110 270 190 270H270V518L190 570 49 880z" />
      <path fill="#BF4F31" d="M49 385C62 320 120 270 190 270H270V321H185C115 321 55 365 49 415z" />
      <path fill={ink} d="M49 385C50 365 55 350 62 335L170 105C188 68 222 49 262 49H445A336 344 0 0 1 668 136L650 270 562 392C560 322 510 270 442 270H190C120 270 62 320 49 385z" />
      <path fill={ink} d="M562 392C562 465 510 517 442 517H396L273 737H445A336 344 0 0 0 759 270H735C650 270 590 320 562 392z" />
      <path fill={inkFold} d="M562 392C590 320 650 270 735 270H759Q768 295 772 323C680 323 610 340 562 415z" />
      <path fill={ink} d="M49 880C60 800 115 737 190 737H270V940C270 980 245 1015 210 1035L49 1120z" />
      <path fill={inkFold} d="M49 880C60 800 115 737 190 737H270V788H195C115 788 55 840 49 905z" />
      <path fill="#DC9F56" d="M49 880C52 850 58 835 70 812L183 578C203 535 230 517 270 517H396L273 737H190C115 737 60 800 49 880z" />
      {/* F: top bar, middle bar, stem */}
      <path fill="#E25E37" d="M562 392C565 370 572 350 577 340L682 112C702 70 735 49 780 49H1294L1211 205C1190 247 1155 270 1110 270H735C650 270 590 320 562 392z" />
      <path fill="#DC9F56" d="M818 484H1136L1045 650C1025 687 1000 704 960 704H678C745 650 798 575 818 484z" />
      <path fill="#E25E37" d="M530 770C585 757 635 735 678 704H751V935C751 980 728 1015 690 1035L530 1120z" />
      <path fill="#BF4F31" d="M530 770C585 757 635 735 678 704H751V751C640 751 535 790 533 900H530z" />
    </svg>
  );
}

export default function Logo({ dark = false, className = "" }) {
  return (
    <Link href="/" className={`inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${className}`} aria-label="PackForge AI home">
      <LogoMark dark={dark} />
      <span className={`text-lg font-extrabold tracking-tight ${dark ? "text-white" : "text-ink"}`}>
        PackForge<span className={dark ? "text-[#F2855A]" : "text-[#B8431F]"}> AI</span>
      </span>
    </Link>
  );
}
