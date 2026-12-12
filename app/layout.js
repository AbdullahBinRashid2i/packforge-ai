import {
  Poppins,
  Inter,
  Playfair_Display,
  Abril_Fatface,
  Great_Vibes,
  Bebas_Neue,
  Plus_Jakarta_Sans,
  DM_Serif_Display,
  Montserrat,
  Anton,
  Fredoka,
  Pacifico,
  Amiri,
  Reem_Kufi,
  Lalezar,
} from "next/font/google";
import "./globals.css";

// App UI fonts
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-poppins",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
});

// Main app font (headings and text)
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
});

// Packaging display, serif & script fonts
const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-playfair",
});

const abril = Abril_Fatface({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-abril",
});

const greatVibes = Great_Vibes({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-great-vibes",
});

const bebasNeue = Bebas_Neue({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-bebas",
});

// More packaging fonts (used by the AI designs: luxury serif, snack poster,
// rounded kids, casual script, and Arabic-style faces for dates & sweets)
const dmSerif = DM_Serif_Display({ subsets: ["latin"], weight: ["400"], variable: "--font-dm-serif", preload: false });
const montserrat = Montserrat({ subsets: ["latin"], weight: ["500", "700", "800"], variable: "--font-montserrat", preload: false });
const anton = Anton({ subsets: ["latin"], weight: ["400"], variable: "--font-anton", preload: false });
const fredoka = Fredoka({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-fredoka", preload: false });
const pacifico = Pacifico({ subsets: ["latin"], weight: ["400"], variable: "--font-pacifico", preload: false });
const amiri = Amiri({ subsets: ["arabic", "latin"], weight: ["400", "700"], variable: "--font-amiri", preload: false });
const reemKufi = Reem_Kufi({ subsets: ["arabic", "latin"], weight: ["400", "600", "700"], variable: "--font-reem-kufi", preload: false });
const lalezar = Lalezar({ subsets: ["arabic", "latin"], weight: ["400"], variable: "--font-lalezar", preload: false });

export const metadata = {
  title: "PackForge AI",
  description: "Design print-ready packaging in minutes",
};

export const viewport = {
  themeColor: "#4B32C3",
};

export default function RootLayout({ children }) {
  const fontClasses = [
    jakarta.variable,
    poppins.variable,
    inter.variable,
    playfair.variable,
    abril.variable,
    greatVibes.variable,
    bebasNeue.variable,
    dmSerif.variable,
    montserrat.variable,
    anton.variable,
    fredoka.variable,
    pacifico.variable,
    amiri.variable,
    reemKufi.variable,
    lalezar.variable,
  ].join(" ");

  return (
    <html lang="en" className={fontClasses}>
      <body className="min-h-screen bg-bg text-ink antialiased">
        {children}
      </body>
    </html>
  );
}
