export interface ToolboxAgentLite {
  id: string;
  name: string;
  email: string | null;
  active: boolean;
}

export interface RosterRowLite {
  id?: string;
  toolbox_agent_id: string;
  personal_cell: string | null;
  sms_consent: boolean;
  consent_date: string | null;
  consent_collected_by: string | null;
  sisu_agent_id: string | null;
  sisu_agent_name: string | null;
}

export type ImportRowStatus = "new" | "existing_conflict" | "unmatched";

export interface ParsedRosterImportRow {
  rowIndex: number;
  rawName: string;
  rawEmail: string;
  rawCell: string;
  normalizedCell: string | null;
  phoneInvalid: boolean;
  consent: boolean;
  consentDate: string | null;
  collectedBy: string;
  status: ImportRowStatus;
  matchedAgent: ToolboxAgentLite | null;
  existingRoster: RosterRowLite | null;
  unmatchedReason?: string;
}

export interface RosterImportPreview {
  delimiter: "tab" | "comma";
  headers: string[];
  rows: ParsedRosterImportRow[];
  error?: string;
}

export function normalizeUsPhone(raw: string | null | undefined): string | null {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

export function formatPhoneDisplay(phone: string | null | undefined): string {
  const norm = normalizeUsPhone(phone);
  if (!norm) return phone || "";
  const d = norm.slice(2);
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

function parseFlexibleDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const slash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(s);
  if (slash) {
    const m = Number(slash[1]);
    const d = Number(slash[2]);
    let y = Number(slash[3]);
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return null;
}

function parseDelimitedLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseRosterImport(
  rawText: string,
  hubAgents: ToolboxAgentLite[],
  existingRosterByAgentId: Map<string, RosterRowLite>,
): RosterImportPreview {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    return {
      delimiter: "comma",
      headers: [],
      rows: [],
      error: "Paste at least a header row and one agent row (from CSV or Google Sheets).",
    };
  }

  const firstLine = lines[0];
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const isTab = tabCount >= commaCount && tabCount > 0;
  const delimChar = isTab ? "\t" : ",";

  const headers = parseDelimitedLine(firstLine, delimChar);
  const lowerHeaders = headers.map((h) => h.trim().toLowerCase());

  const col = (test: (h: string) => boolean) => lowerHeaders.findIndex(test);
  const iName = col((h) => h === "name" || h === "agent" || h === "agent name");
  const iEmail = col((h) => h.includes("email"));
  const iCell = col((h) => h.includes("cell") || (h.includes("phone") && !h.includes("fub")));
  const iConsent = col((h) => h.startsWith("consent") && !h.includes("date"));
  const iDate = col((h) => h.includes("consent") && h.includes("date"));
  const iBy = col((h) => h.includes("collected"));

  if (iEmail < 0 || iCell < 0 || iConsent < 0) {
    return {
      delimiter: isTab ? "tab" : "comma",
      headers,
      rows: [],
      error:
        "Missing required columns. Header row must include Email, Personal Cell (or Cell/Phone), and Consent columns.",
    };
  }

  const byEmail = new Map<string, ToolboxAgentLite>();
  for (const a of hubAgents) {
    const em = (a.email || "").trim().toLowerCase();
    if (em) byEmail.set(em, a);
  }

  const rows: ParsedRosterImportRow[] = [];

  for (let idx = 1; idx < lines.length; idx++) {
    const cells = parseDelimitedLine(lines[idx], delimChar);
    const get = (i: number) => (i >= 0 && cells[i] !== undefined ? cells[i].trim() : "");

    const rawName = get(iName);
    const rawEmail = get(iEmail).toLowerCase();
    const rawCell = get(iCell);
    const rawConsent = get(iConsent);
    const rawDate = get(iDate);
    const collectedBy = get(iBy);

    if (!rawName && !rawEmail) continue;

    const normalizedCell = normalizeUsPhone(rawCell);
    const phoneInvalid = Boolean(rawCell && !normalizedCell);
    const consent = /^(y|yes|true|x|✓|✔|1)$/i.test(rawConsent);
    const consentDate = parseFlexibleDate(rawDate);

    let matchedAgent: ToolboxAgentLite | null = null;
    let unmatchedReason: string | undefined;

    if (!rawEmail) {
      unmatchedReason = "Missing email address";
    } else if (!rawEmail.endsWith("@mattsmithrealestategroup.com")) {
      unmatchedReason = "Not an @mattsmithrealestategroup.com email";
    } else {
      matchedAgent = byEmail.get(rawEmail) || null;
      if (!matchedAgent) {
        unmatchedReason = "Email not found in Hub Agents (toolbox_agents)";
      }
    }

    const existingRoster = matchedAgent
      ? existingRosterByAgentId.get(matchedAgent.id) || null
      : null;

    const hasExistingData = Boolean(
      existingRoster &&
        (existingRoster.personal_cell ||
          existingRoster.sms_consent ||
          existingRoster.consent_date ||
          existingRoster.consent_collected_by),
    );

    const status: ImportRowStatus = !matchedAgent
      ? "unmatched"
      : hasExistingData
        ? "existing_conflict"
        : "new";

    rows.push({
      rowIndex: idx + 1,
      rawName,
      rawEmail,
      rawCell,
      normalizedCell,
      phoneInvalid,
      consent,
      consentDate,
      collectedBy,
      status,
      matchedAgent,
      existingRoster,
      unmatchedReason,
    });
  }

  return {
    delimiter: isTab ? "tab" : "comma",
    headers,
    rows,
  };
}
