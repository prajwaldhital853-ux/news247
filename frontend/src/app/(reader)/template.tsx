import { FilePass } from "@/components/Edition";

/* The template remounts on every navigation, so the edition pass runs once per
   page, after that page's tree has hydrated. */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <FilePass />
    </>
  );
}
