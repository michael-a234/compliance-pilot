import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Compliance Pilot by Avero", template: "%s | Compliance Pilot by Avero" },
  applicationName: "Compliance Pilot by Avero",
  description: "Compliance Pilot by Avero, from Avero Safety, helps small and medium-sized businesses track SOC 2 Security readiness.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
