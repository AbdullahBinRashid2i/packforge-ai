import {
  Poppins,
  Inter,
  Playfair_Display,
  Abril_Fatface,
  Great_Vibes,
  Bebas_Neue,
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

export const metadata = {
  title: "PackForge AI",
  description: "Design print-ready packaging in minutes",
};

export default function RootLayout({ children }) {
  const fontClasses = [
    poppins.variable,
    inter.variable,
    playfair.variable,
    abril.variable,
    greatVibes.variable,
    bebasNeue.variable,
  ].join(" ");

  return (
    <html lang="en" className={fontClasses}>
      <body className="min-h-screen bg-bg text-ink antialiased">
        {children}
      </body>
    </html>
  );
}
