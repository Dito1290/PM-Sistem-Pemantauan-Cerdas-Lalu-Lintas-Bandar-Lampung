import { useTheme } from "@/lib/theme";
import { Faq } from "../landing/sections/Faq";
import { HowItWorks } from "../landing/sections/HowItWorks";
import { Panorama } from "../landing/sections/Panorama";
import { SiteFooter } from "../landing/sections/SiteFooter";
import { SiteHeader } from "../landing/sections/SiteHeader";
import { Hero3D } from "./Hero3D";

export function Landing3DPage() {
  const { theme, setTheme } = useTheme();
  return (
    <div data-theme={theme} className="min-h-svh bg-ground text-ink">
      <SiteHeader theme={theme} onTheme={setTheme} />
      <main>
        <Hero3D theme={theme} />
        <HowItWorks />
        <div className="tapis-x" aria-hidden="true" />
        <Panorama />
        <Faq />
      </main>
      <SiteFooter />
    </div>
  );
}
