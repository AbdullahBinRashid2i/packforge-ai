import Logo from "./Logo";
import HeroBox from "../HeroBox";

// Two-column frame for log in / sign up: a dark brand panel with the 3D box
// on the left (large screens), the form on the right.
export default function AuthShell({ title, subtitle, children }) {
  return (
    <main className="min-h-screen bg-bg lg:grid lg:grid-cols-[1fr_minmax(440px,560px)]">
      <section className="pf-night relative hidden flex-col justify-between overflow-hidden p-10 lg:flex">
        <Logo dark />
        <div className="mx-auto w-full max-w-[520px]">
          <div className="pf-glass rounded-[28px] p-3">
            <div className="rounded-[22px] bg-gradient-to-b from-white to-[#ECE7FB]">
              <HeroBox height={380} />
            </div>
          </div>
        </div>
        <div>
          <p className="text-2xl font-extrabold text-white">Your boxes, saved and ready to print.</p>
          <p className="mt-2 text-white/65">Log in to keep every design and open it again any time.</p>
        </div>
      </section>

      <section className="flex min-h-screen items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-md">
          <div className="lg:hidden">
            <Logo />
          </div>
          <h1 className="mt-10 text-3xl font-extrabold lg:mt-0">{title}</h1>
          <p className="mt-2 text-ink/60">{subtitle}</p>
          {children}
        </div>
      </section>
    </main>
  );
}
