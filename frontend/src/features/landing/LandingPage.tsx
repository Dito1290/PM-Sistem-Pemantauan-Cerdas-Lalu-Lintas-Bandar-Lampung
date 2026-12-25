import { useTheme } from "@/lib/theme";
import { CameraHero } from "./sections/CameraHero";
import { Faq } from "./sections/Faq";
import { HowItWorks } from "./sections/HowItWorks";
import { Panorama } from "./sections/Panorama";
import { SiteFooter } from "./sections/SiteFooter";
import { SiteHeader } from "./sections/SiteHeader";

export function LandingPage() {
  const { theme, setTheme } = useTheme();

  return (
    <div data-theme={theme} className="min-h-svh bg-ground text-ink">
      <SiteHeader theme={theme} onTheme={setTheme} />
      <main>
        <CameraHero />
        <HowItWorks />
        <div className="tapis-x" aria-hidden="true" />
        <Panorama />
        <Faq />
      </main>
      <SiteFooter />
    </div>
  );
}
