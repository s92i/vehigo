import Nav from "@/components/layout/Nav";
import Footer from "@/components/layout/Footer";

export default function InformationalLayout({ children }: { children: React.ReactNode }) {
  return <><Nav />{children}<Footer /></>;
}
