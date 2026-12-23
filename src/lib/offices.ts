/** Office codes as stored in the database, and the names people use. */
export const OFFICE_NAMES: Record<string, string> = {
  rolla: "Rolla",
  str: "St. Robert",
  st_robert: "St. Robert",
  loz: "Lake of the Ozarks",
  osage_beach: "Osage Beach",
};

export function officeName(office: string | null | undefined): string {
  if (!office) return "Office";
  return (
    OFFICE_NAMES[office.toLowerCase()] ??
    office.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}
