import { createFileRoute, Navigate } from "@tanstack/react-router";
import { SegmentedControl } from "@/components/segmented-control";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Mail,
  CheckCircle,
  AlertTriangle,
  Upload,
  Loader2,
  Eye,
  Save,
  Settings,
  ChevronRight,
  Image as ImageIcon,
  Phone,
  Search,
  Copy,
  Check,
} from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ToolCanvas } from "@/components/tool-canvas";
import {
  getSignatureRoster,
  getTeamConfig,
  saveAgentSignatureData,
  saveTeamConfig,
  uploadHeadshot,
  pushSignatureToGmail,
} from "@/lib/signatures.functions";

export const Route = createFileRoute("/_authenticated/signatures")({
  component: SignaturesPage,
  head: () => ({ meta: [{ title: "Email signatures — MSREG Hub" }] }),
});

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------
interface AgentSig {
  id: string;
  email: string;
  name: string;
  active: boolean;
  headshot_url?: string | null;
  sig: {
    id: string;
    toolbox_agent_id: string;
    title: string | null;
    mobile_phone: string | null;
    office_phone: string | null;
    headshot_url: string | null;
    office1_label: string | null;
    office1_addr: string | null;
    office2_label: string | null;
    office2_addr: string | null;
    show_office_rolla?: boolean | null;
    show_office_strobert?: boolean | null;
    show_office_osage?: boolean | null;
    office_rolla_addr?: string | null;
    office_strobert_addr?: string | null;
    office_osage_addr?: string | null;
    gmail_email: string | null;
    last_pushed_at: string | null;
    last_push_status: "success" | "error" | null;
    last_push_error: string | null;
  } | null;
}

interface TeamConfig {
  id: string;
  accolade_line1: string;
  accolade_line2: string;
  website_url: string;
  valuation_url: string;
  facebook_url: string;
  instagram_url: string;
  logo_url: string;
  icon_fb_url: string;
  icon_ig_url: string;
  icon_web_url: string;
  html_template?: string | null;
  office_rolla_addr?: string | null;
  office_strobert_addr?: string | null;
  office_osage_addr?: string | null;
}

// ----------------------------------------------------------------
// Completeness checker
// ----------------------------------------------------------------
function sigCompleteness(agent: AgentSig): { complete: boolean; missing: string[] } {
  const s = agent.sig;
  const missing: string[] = [];

  const title = s?.title;
  const mobilePhone = s?.mobile_phone;
  const headshotUrl = s?.headshot_url || agent.headshot_url;
  const gmailEmail = s?.gmail_email || agent.email;
  const hasOffice = s
    ? (s.show_office_rolla ?? true) ||
    s.show_office_strobert ||
    s.show_office_osage ||
    !!s.office1_addr
    : true;

  if (!title) missing.push("Title");
  if (!mobilePhone) missing.push("Mobile phone");
  if (!headshotUrl) missing.push("Headshot");
  if (!gmailEmail) missing.push("Gmail email");
  if (!hasOffice) missing.push("Office address");

  return { complete: missing.length === 0, missing };
}

// ----------------------------------------------------------------
// HTML Signature Generator  (client-side, pixel-perfect match to prototype)
// ----------------------------------------------------------------
// Simple Handlebars-like parser for signature templates
function compileTemplate(template: string, data: Record<string, any>): string {
  let rendered = template;

  // 1. Process {{#if key}} ... {{else}} ... {{/if}}
  const ifElseRegex = /\{\{#if\s+(\w+)\}\}([\s\S]*?)(?:\{\{else\}\}([\s\S]*?))?\{\{\/if\}\}/g;
  rendered = rendered.replace(ifElseRegex, (match, key, trueBranch, falseBranch) => {
    const val = data[key];
    const isTrue = val && String(val).trim() !== "" && String(val) !== "null";
    if (isTrue) {
      return trueBranch;
    } else {
      return falseBranch || "";
    }
  });

  // 2. Process simple variables {{variable}}
  const varRegex = /\{\{(\w+)\}\}/g;
  rendered = rendered.replace(varRegex, (match, key) => {
    const val = data[key];
    return val !== undefined && val !== null && String(val) !== "null" ? String(val) : "";
  });

  return minifySignatureHtml(rendered);
}

export function minifySignatureHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/>\s+</g, "><")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const DEFAULT_SIGNATURE_TEMPLATE = `<!-- HTML EMAIL SIGNATURE TEMPLATE -->
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="700" style="border-collapse:collapse; width:700px; font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; background-color:#ffffff;">
  <!-- TOP BANNER -->
  <tr>
    <td style="padding:0 0 20px 0;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="700" style="border-collapse:collapse; width:700px;">
        <tr>
          <td bgcolor="#16232f" align="center" width="700" style="background-color:#16232f; width:700px; padding:9px 0; border-radius:4px;">
            <span style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; font-size:10px; line-height:13px; font-weight:700; letter-spacing:1.2px; text-transform:uppercase; color:#ffffff;">
              {{accolade_line1}}
            </span>
            {{#if accolade_line2}}
            <span style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; font-size:10px; line-height:13px; font-weight:400; letter-spacing:1.2px; text-transform:uppercase; color:#8ba3ba;">
              &nbsp;&nbsp;&middot;&nbsp;&nbsp;{{accolade_line2}}
            </span>
            {{/if}}
          </td>
        </tr>
      </table>
    </td>
  </tr>

  <!-- MAIN AREA -->
  <tr>
    <td style="padding:0;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="700" style="border-collapse:collapse; width:700px;">
        <tr>
          <!-- COLUMN 1: CIRCULAR PHOTO -->
          <td valign="middle" align="left" width="158" style="width:158px; padding:0 18px 0 0;">
            {{#if headshot_url}}
            <img src="{{headshot_url}}" alt="{{name}}" width="140" height="140" border="0" style="display:block; width:140px; height:140px; border-radius:50%; object-fit:cover; object-position:center top; border:1px solid #e2e8f0;" />
            {{else}}
            <div style="width:140px; height:140px; background-color:#f7fafc; border:1px dashed #cbd5e0; border-radius:50%; display:inline-block;"></div>
            {{/if}}
          </td>

          <!-- DIVIDER LINE -->
          <td width="1" bgcolor="#e2e8f0" style="width:1px; background-color:#e2e8f0; font-size:0; line-height:0;">&nbsp;</td>

          <!-- COLUMN 2: NAME, TITLE, LOGO -->
          <td valign="middle" align="left" width="205" style="width:205px; padding:0 18px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="169" style="width:169px;">
              <tr>
                <td align="left" style="padding:0 0 3px 0;">
                  <span style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; font-size:23px; line-height:27px; font-weight:700; color:#16232f; letter-spacing:-0.4px; white-space:nowrap;">
                    {{name}}
                  </span>
                </td>
              </tr>
              <tr>
                <td align="left" style="padding:0 0 14px 0;">
                  <span style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; font-size:10px; line-height:13px; font-weight:700; color:#8ba3ba; text-transform:uppercase; letter-spacing:1px; white-space:nowrap;">
                    {{title}}
                  </span>
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:0;">
                  {{#if logo_url}}
                  <a href="{{website_url}}" target="_blank" style="text-decoration:none; display:block;">
                    <img src="{{logo_url}}" alt="Matt Smith Real Estate Group" width="125" border="0" style="display:block; width:125px; height:auto; margin:0 auto;" />
                  </a>
                  {{/if}}
                </td>
              </tr>
            </table>
          </td>

          <!-- DIVIDER LINE -->
          <td width="1" bgcolor="#e2e8f0" style="width:1px; background-color:#e2e8f0; font-size:0; line-height:0;">&nbsp;</td>

          <!-- COLUMN 3: PHONES, ADDRESSES, CTA, SOCIALS -->
          <td valign="top" align="left" width="299" style="padding:0 0 0 18px; width:299px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="281" height="140" style="width:281px; height:140px;">
              <!-- Phone Row -->
              <tr>
                <td align="left" valign="top" style="padding:0 0 14px 0; font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; font-size:11px; line-height:15px; color:#16232f; white-space:nowrap;">
                  {{#if mobile_phone}}
                  <span style="color:#C9A84C; font-weight:700; font-size:9px; letter-spacing:0.5px;">M</span>&nbsp;<strong style="font-weight:700;">{{mobile_phone}}</strong>
                  {{/if}}
                  {{#if office_phone}}
                  <span style="color:#cbd5e0;">&nbsp;&nbsp;|&nbsp;&nbsp;</span>
                  <span style="color:#8ba3ba; font-weight:700; font-size:9px; letter-spacing:0.5px;">O</span>&nbsp;<span style="color:#4a5568;">{{office_phone}}</span>
                  {{/if}}
                </td>
              </tr>

              <!-- Office Addresses -->
              <tr>
                <td valign="top" style="padding:0 0 16px 0;">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="281" style="width:281px;">
                    <tr>
                      {{#if office1_addr}}
                      <td align="left" valign="top" style="padding:0 10px 6px 0; width:135px;">
                        <div style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; font-size:10px; line-height:13px; font-weight:700; color:#16232f; text-transform:uppercase; letter-spacing:0.5px;">{{office1_label}}</div>
                        <div style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; font-size:9px; line-height:13px; color:#718096; padding-top:2px;">{{office1_addr}}</div>
                      </td>
                      {{/if}}
                      {{#if office2_addr}}
                      <td align="left" valign="top" style="padding:0 0 6px 0; width:136px;">
                        <div style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; font-size:10px; line-height:13px; font-weight:700; color:#16232f; text-transform:uppercase; letter-spacing:0.5px;">{{office2_label}}</div>
                        <div style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; font-size:9px; line-height:13px; color:#718096; padding-top:2px;">{{office2_addr}}</div>
                      </td>
                      {{/if}}
                    </tr>
                    {{#if office3_addr}}
                    <tr>
                      <td align="left" valign="top" colspan="2" style="padding:4px 0 0 0;">
                        <div style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; font-size:10px; line-height:13px; font-weight:700; color:#16232f; text-transform:uppercase; letter-spacing:0.5px;">{{office3_label}}</div>
                        <div style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; font-size:9px; line-height:13px; color:#718096; padding-top:2px;">{{office3_addr}}</div>
                      </td>
                    </tr>
                    {{/if}}
                  </table>
                </td>
              </tr>

              <!-- CTA Button + Socials Row -->
              <tr>
                <td valign="bottom" style="padding:0;">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="281" style="width:281px;">
                    <tr>
                      <!-- Call to Action Button -->
                      <td align="left" valign="middle" style="padding:0;">
                        {{#if valuation_url}}
                        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                          <tr>
                            <td bgcolor="#1e70e6" align="center" style="background-color:#1e70e6; border-radius:4px; padding:9px 16px;">
                              <a href="{{valuation_url}}" target="_blank" style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; font-size:10px; line-height:13px; font-weight:700; color:#ffffff; text-decoration:none; display:inline-block; text-transform:uppercase; letter-spacing:0.5px; white-space:nowrap;">
                                Instant Home Valuation &rarr;
                              </a>
                            </td>
                          </tr>
                        </table>
                        {{/if}}
                      </td>

                      <!-- Social Icons -->
                      <td align="right" valign="middle" style="padding:0;">
                        <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="right">
                          <tr>
                            {{#if facebook_url}}
                            <td style="padding:0 0 0 8px;">
                              <a href="{{facebook_url}}" target="_blank" style="text-decoration:none;">
                                <img src="{{icon_fb_url}}" alt="Facebook" width="18" height="18" border="0" style="display:block; width:18px; height:18px;" />
                              </a>
                            </td>
                            {{/if}}
                            {{#if instagram_url}}
                            <td style="padding:0 0 0 8px;">
                              <a href="{{instagram_url}}" target="_blank" style="text-decoration:none;">
                                <img src="{{icon_ig_url}}" alt="Instagram" width="18" height="18" border="0" style="display:block; width:18px; height:18px;" />
                              </a>
                            </td>
                            {{/if}}
                            {{#if website_url}}
                            <td style="padding:0 0 0 8px;">
                              <a href="{{website_url}}" target="_blank" style="text-decoration:none;">
                                <img src="{{icon_web_url}}" alt="Website" width="18" height="18" border="0" style="display:block; width:18px; height:18px;" />
                              </a>
                            </td>
                            {{/if}}
                          </tr>
                        </table>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>

  <!-- BOTTOM BAR ACCENT -->
  <tr>
    <td height="1" style="font-size:0; line-height:0; padding:20px 0 0 0; border-top:2px solid #C9A84C;">&nbsp;</td>
  </tr>
</table>`;

function buildSignatureHtml(agent: AgentSig, team: TeamConfig): string {
  const s = agent.sig;

  const rollaAddr =
    s?.office_rolla_addr || team.office_rolla_addr || "1043 Kingshighway, Rolla, MO 65401";
  const strobertAddr =
    s?.office_strobert_addr ||
    team.office_strobert_addr ||
    "157 Saint Robert Blvd, St. Robert, MO 65584";
  const osageAddr =
    s?.office_osage_addr || team.office_osage_addr || "456 Shore Dr, Osage Beach, MO 65065";

  const showRolla = s?.show_office_rolla ?? true;
  const showStRobert = s?.show_office_strobert ?? false;
  const showOsage = s?.show_office_osage ?? false;

  const activeOffices: Array<{ label: string; addr: string }> = [];
  if (showRolla && rollaAddr) activeOffices.push({ label: "Rolla", addr: rollaAddr });
  if (showStRobert && strobertAddr) activeOffices.push({ label: "St. Robert", addr: strobertAddr });
  if (showOsage && osageAddr) activeOffices.push({ label: "Osage Beach", addr: osageAddr });
  if (s?.office1_addr)
    activeOffices.push({ label: s.office1_label || "Primary Office", addr: s.office1_addr });
  if (s?.office2_addr)
    activeOffices.push({ label: s.office2_label || "Second Office", addr: s.office2_addr });

  const o1 = activeOffices[0];
  const o2 = activeOffices[1];
  const o3 = activeOffices[2];

  const data = {
    name: agent.name || "",
    email: agent.email || "",
    title: s?.title ?? "",
    mobile_phone: s?.mobile_phone ?? "",
    office_phone: s?.office_phone || "(573) 451-2020",
    headshot_url: (s?.headshot_url || agent.headshot_url || "").split("#")[0],
    office1_label: o1?.label ?? "",
    office1_addr: o1?.addr ?? "",
    office2_label: o2?.label ?? "",
    office2_addr: o2?.addr ?? "",
    office3_label: o3?.label ?? "",
    office3_addr: o3?.addr ?? "",
    office_rolla_addr: showRolla ? rollaAddr : "",
    office_strobert_addr: showStRobert ? strobertAddr : "",
    office_osage_addr: showOsage ? osageAddr : "",
    gmail_email: s?.gmail_email ?? "",
    accolade_line1: team.accolade_line1 || "",
    accolade_line2: team.accolade_line2 || "",
    website_url: team.website_url || "",
    valuation_url: team.valuation_url || "",
    facebook_url: team.facebook_url || "",
    instagram_url: team.instagram_url || "",
    logo_url: team.logo_url || "",
    icon_fb_url: team.icon_fb_url || "",
    icon_ig_url: team.icon_ig_url || "",
    icon_web_url: team.icon_web_url || "",
  };

  const template = team.html_template || DEFAULT_SIGNATURE_TEMPLATE;
  return compileTemplate(template, data);
}

// ----------------------------------------------------------------
// Signature Preview Component
// ----------------------------------------------------------------
function SignaturePreview({ html }: { html: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) return;
    doc.open();
    doc.write(`<!DOCTYPE html><html><head>
      <meta charset="utf-8" />
      <style>
        body { margin: 0; padding: 20px; background: #ffffff; font-size: 0; }
      </style>
    </head><body>${html}</body></html>`);
    doc.close();
  }, [html]);

  const copyHtml = async () => {
    try {
      await navigator.clipboard.writeText(html);
      setCopied(true);
      toast.success("Signature HTML copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy signature HTML");
    }
  };

  return (
    <ToolCanvas
      title="Live Gmail paper canvas"
      badge="Client-Facing Signature"
      actions={
        <Button
          variant="outline"
          size="sm"
          onClick={copyHtml}
          className="h-7 text-xs gap-1.5 border-border bg-surface-1"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied HTML" : "Copy HTML"}
        </Button>
      }
    >
      <div className="w-full overflow-x-auto py-2 flex justify-center">
        <iframe
          ref={iframeRef}
          title="Signature preview"
          className="w-full max-w-[740px] border-0 rounded-md bg-white"
          style={{ height: 260 }}
          sandbox="allow-same-origin"
        />
      </div>
    </ToolCanvas>
  );
}

// ----------------------------------------------------------------
// Completeness Badge
// ----------------------------------------------------------------
function CompletenessBadge({ agent }: { agent: AgentSig }) {
  const { complete, missing } = sigCompleteness(agent);
  if (complete) {
    return (
      <Badge variant="outline" className="bg-success-subtle text-success border-success-line text-xs gap-1 font-medium">
        <CheckCircle className="h-3 w-3" /> Ready to deploy
      </Badge>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <Badge variant="outline" className="bg-warning-subtle text-warning border-warning-line text-xs gap-1 font-medium">
        <AlertTriangle className="h-3 w-3" /> Incomplete
      </Badge>
      <span className="text-xs text-muted-foreground hidden sm:inline">
        Need: {missing.slice(0, 2).join(", ")}
        {missing.length > 2 ? ` +${missing.length - 2}` : ""}
      </span>
    </div>
  );
}

// ----------------------------------------------------------------
// Agent Edit Sheet
// ----------------------------------------------------------------
interface AgentSheetProps {
  agent: AgentSig | null;
  team: TeamConfig | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}

function AgentSheet({ agent, team, open, onClose, onSaved }: AgentSheetProps) {
  const saveFn = useServerFn(saveAgentSignatureData);
  const uploadFn = useServerFn(uploadHeadshot);
  const pushFn = useServerFn(pushSignatureToGmail);

  const [pushing, setPushing] = useState(false);
  const [form, setForm] = useState({
    title: "",
    mobile_phone: "",
    office_phone: "",
    headshot_url: "",
    office1_label: "",
    office1_addr: "",
    office2_label: "",
    office2_addr: "",
    show_office_rolla: true,
    show_office_strobert: false,
    show_office_osage: false,
    office_rolla_addr: "",
    office_strobert_addr: "",
    office_osage_addr: "",
    gmail_email: "",
  });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [activeTab, setActiveTab] = useState<"edit" | "preview">("edit");
  const fileRef = useRef<HTMLInputElement>(null);

  // Reset form when agent changes
  useEffect(() => {
    if (!agent) return;
    const s = agent.sig;
    setForm({
      title: s?.title ?? "",
      mobile_phone: s?.mobile_phone ?? "",
      office_phone: s?.office_phone ?? "(573) 451-2020",
      headshot_url: s?.headshot_url || agent.headshot_url || "",
      office1_label: s?.office1_label ?? "",
      office1_addr: s?.office1_addr ?? "",
      office2_label: s?.office2_label ?? "",
      office2_addr: s?.office2_addr ?? "",
      show_office_rolla: s?.show_office_rolla ?? true,
      show_office_strobert: s?.show_office_strobert ?? false,
      show_office_osage: s?.show_office_osage ?? false,
      office_rolla_addr: s?.office_rolla_addr ?? "",
      office_strobert_addr: s?.office_strobert_addr ?? "",
      office_osage_addr: s?.office_osage_addr ?? "",
      gmail_email: s?.gmail_email || agent.email || "",
    });
  }, [agent]);

  const previewHtml = useMemo(() => {
    if (!agent || !team) return "";
    const synth: AgentSig = {
      ...agent,
      sig: { ...agent.sig, ...form, toolbox_agent_id: agent.id, id: agent.sig?.id ?? "" } as any,
    };
    return buildSignatureHtml(synth, team);
  }, [agent, team, form]);

  const handleUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file || !agent) return;
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        toast.error("Please upload a JPG, PNG, or WebP image.");
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        toast.error("Image must be under 8 MB.");
        return;
      }
      setUploading(true);
      try {
        const reader = new FileReader();
        const base64 = await new Promise<string>((res, rej) => {
          reader.onload = () => res(reader.result as string);
          reader.onerror = rej;
          reader.readAsDataURL(file);
        });
        const result = await uploadFn({
          data: {
            toolbox_agent_id: agent.id,
            filename: file.name,
            base64,
            mime_type: file.type as any,
          },
        });
        setForm((f) => ({ ...f, headshot_url: result.url }));
        toast.success("Headshot uploaded");
      } catch (err: any) {
        toast.error(err.message ?? "Upload failed");
      } finally {
        setUploading(false);
        if (fileRef.current) fileRef.current.value = "";
      }
    },
    [agent, uploadFn],
  );

  const handleSave = async (silent = false): Promise<boolean> => {
    if (!agent) return false;
    setSaving(true);
    try {
      await saveFn({
        data: {
          toolbox_agent_id: agent.id,
          ...form,
        },
      });
      if (!silent) toast.success("Signature data saved");
      onSaved();
      return true;
    } catch (err: any) {
      toast.error(err.message ?? "Save failed");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handlePush = async () => {
    if (!agent) return;
    setPushing(true);
    try {
      // 1. Always save the form data first so changes are persisted to the database
      toast.loading(`Saving signature details...`, { id: "push-single" });
      const saved = await handleSave(true);
      if (!saved) {
        toast.dismiss("push-single");
        return;
      }

      // 2. Push updated signature to Gmail via Workspace API
      toast.loading(`Publishing signature for ${fullName} to Gmail...`, { id: "push-single" });
      const results = await pushFn({
        data: { toolbox_agent_ids: [agent.id] },
      });
      const res = results[0];
      if (res?.status === "error") {
        toast.error(res.error ?? "Failed to push signature to Gmail.", { id: "push-single" });
      } else {
        toast.success("Signature saved and successfully published to Gmail!", { id: "push-single" });
      }
      onSaved();
    } catch (err: any) {
      toast.error(err.message ?? "Failed to publish signature.", { id: "push-single" });
    } finally {
      setPushing(false);
    }
  };

  const field = (
    id: string,
    label: string,
    key: keyof typeof form,
    placeholder?: string,
    type = "text",
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Input
        id={id}
        type={type}
        value={(form[key] as string) ?? ""}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
        placeholder={placeholder}
        className="h-9 text-sm"
      />
    </div>
  );

  if (!agent) return null;
  const fullName = agent.name || agent.email || "Unknown Agent";

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-full sm:max-w-2xl lg:max-w-3xl overflow-y-auto flex flex-col gap-0 p-0 border-l border-border bg-card"
      >
        {/* Header */}
        <SheetHeader className="px-6 py-5 border-b border-border shrink-0 bg-muted">
          <SheetTitle className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-surface-2 text-muted-foreground flex items-center justify-center text-sm font-semibold shrink-0">
              {(agent.name?.[0] ?? agent.email?.[0] ?? "?").toUpperCase()}
            </div>
            <div className="text-left">
              <div className="font-semibold text-base text-foreground">{fullName}</div>
              <div className="text-xs font-normal text-muted-foreground mt-0.5">{agent.email}</div>
            </div>
            <div className="ml-auto">
              <CompletenessBadge agent={agent} />
            </div>
          </SheetTitle>
        </SheetHeader>

        {/* Tab bar */}
        <div className="flex border-b border-border shrink-0 bg-muted">
          {(["edit", "preview"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={cn(
                "flex-1 py-3 text-xs font-semibold capitalize transition-colors border-b-2",
                activeTab === tab
                  ? "text-accent border-accent bg-accent-subtle"
                  : "text-muted-foreground border-transparent hover:text-foreground hover:bg-muted",
              )}
            >
              {tab === "edit" ? "Profile & location details" : "Live signature canvas"}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          {activeTab === "edit" ? (
            <div className="space-y-6">
              {/* Personal */}
              <div className="rounded-lg border border-border bg-muted p-4 space-y-3">
                <p className="text-xs font-semibold text-accent">
                  Personal information
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {field("title", "Title / Role", "title", "REALTOR®, Team Lead, etc.")}
                  {field(
                    "gmail_email",
                    "Gmail Address",
                    "gmail_email",
                    "agent@mattsmithrealestategroup.com",
                    "email",
                  )}
                  {field("mobile_phone", "Mobile Phone", "mobile_phone", "(573) 555-0100")}
                  {field("office_phone", "Office Phone", "office_phone", "(573) 555-0200")}
                </div>
              </div>

              {/* Headshot */}
              <div className="rounded-lg border border-border bg-muted p-4 space-y-3">
                <p className="text-xs font-semibold text-accent">
                  Agent headshot photo
                </p>
                <div className="flex items-start gap-4">
                  {form.headshot_url ? (
                    <img
                      src={form.headshot_url}
                      alt="Headshot preview"
                      className="h-20 w-18 rounded-lg object-cover object-top border border-border shrink-0"
                    />
                  ) : (
                    <div className="h-20 w-18 rounded-lg bg-surface-2 border border-dashed border-border shrink-0 flex items-center justify-center">
                      <ImageIcon className="h-5 w-5 text-muted-foreground" />
                    </div>
                  )}
                  <div className="flex-1 space-y-2">
                    <Input
                      value={form.headshot_url}
                      onChange={(e) => setForm((f) => ({ ...f, headshot_url: e.target.value }))}
                      placeholder="https://... (paste a permanent public URL)"
                      className="h-9 text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={handleUpload}
                        id="headshot-upload"
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-xs h-8 border-border"
                        disabled={uploading}
                        onClick={() => fileRef.current?.click()}
                      >
                        {uploading ? (
                          <>
                            <Loader2 className="h-3 w-3 mr-1.5 animate-spin" /> Uploading…
                          </>
                        ) : (
                          <>
                            <Upload className="h-3 w-3 mr-1.5 text-muted-foreground" /> Upload image file
                          </>
                        )}
                      </Button>
                      <span className="text-xs text-muted-foreground">
                        JPG, PNG, WebP · max 8 MB
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Offices */}
              <div className="rounded-lg border border-border bg-muted p-4 space-y-3">
                <p className="text-xs font-semibold text-accent">
                  Office locations to display
                </p>
                <div className="space-y-2.5">
                  <label className="flex items-start gap-3 p-3 rounded-lg border border-border bg-card hover:bg-muted transition-colors cursor-pointer">
                    <Checkbox
                      checked={form.show_office_rolla}
                      onCheckedChange={(c) =>
                        setForm((prev) => ({ ...prev, show_office_rolla: !!c }))
                      }
                      className="mt-0.5"
                    />
                    <div>
                      <span className="text-xs font-semibold text-foreground">Rolla headquarters</span>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {form.office_rolla_addr ||
                          team?.office_rolla_addr ||
                          "1043 Kingshighway, Rolla, MO 65401"}
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-3 p-3 rounded-lg border border-border bg-card hover:bg-muted transition-colors cursor-pointer">
                    <Checkbox
                      checked={form.show_office_strobert}
                      onCheckedChange={(c) =>
                        setForm((prev) => ({ ...prev, show_office_strobert: !!c }))
                      }
                      className="mt-0.5"
                    />
                    <div>
                      <span className="text-xs font-semibold text-foreground">St. Robert Office</span>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {form.office_strobert_addr ||
                          team?.office_strobert_addr ||
                          "157 Saint Robert Blvd, St. Robert, MO 65584"}
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-3 p-3 rounded-lg border border-border bg-card hover:bg-muted transition-colors cursor-pointer">
                    <Checkbox
                      checked={form.show_office_osage}
                      onCheckedChange={(c) =>
                        setForm((prev) => ({ ...prev, show_office_osage: !!c }))
                      }
                      className="mt-0.5"
                    />
                    <div>
                      <span className="text-xs font-semibold text-foreground">Osage Beach / lake office</span>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {form.office_osage_addr ||
                          team?.office_osage_addr ||
                          "456 Shore Dr, Osage Beach, MO 65065"}
                      </p>
                    </div>
                  </label>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <SignaturePreview html={previewHtml} />

              {/* Raw HTML copy */}
              <div className="rounded-lg border border-border p-4 bg-muted space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Raw HTML source
                  </p>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Click to auto-select
                  </span>
                </div>
                <textarea
                  readOnly
                  value={previewHtml}
                  className="w-full h-28 rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs tabular-nums text-muted-foreground resize-none focus:outline-none focus:ring-1 focus:ring-accent"
                  onClick={(e) => (e.target as HTMLTextAreaElement).select()}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-6 py-4 border-t border-border shrink-0 flex items-center gap-3 bg-muted">
          <Button
            variant="outline"
            className="border-border text-foreground hover:bg-surface-2 font-medium text-xs gap-1.5"
            onClick={() => handleSave(false)}
            disabled={saving || pushing}
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save signature details
          </Button>
          <Button variant="ghost" size="sm" onClick={onClose} className="text-xs text-muted-foreground">
            Cancel
          </Button>
          <div className="flex-1" />
          <Button
            size="sm"
            className="gap-1.5 text-xs bg-primary hover:opacity-90 text-primary-foreground font-medium"
            disabled={pushing || saving}
            onClick={handlePush}
          >
            {pushing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Mail className="h-3.5 w-3.5" />
            )}
            Save &amp; publish to Gmail
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ----------------------------------------------------------------
// Team Config Section
// ----------------------------------------------------------------
function TeamConfigSection({ onChanged }: { onChanged: () => void }) {
  const getRosterFn = useServerFn(getTeamConfig);
  const saveFn = useServerFn(saveTeamConfig);

  const { data: config, isLoading } = useQuery({
    queryKey: ["signature-team-config"],
    queryFn: () => getRosterFn({ data: undefined }),
  });

  const [form, setForm] = useState<Partial<TeamConfig>>({});
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (config) setForm(config as TeamConfig);
  }, [config]);

  const handleSave = async () => {
    if (!form.accolade_line1) return;
    setSaving(true);
    try {
      await saveFn({ data: form as any });
      toast.success("Team signature settings saved");
      onChanged();
    } catch (err: any) {
      toast.error(err.message ?? "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const f = (id: string, label: string, key: keyof TeamConfig, placeholder?: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-semibold text-foreground">
        {label}
      </Label>
      <Input
        id={id}
        value={(form[key] as string) ?? ""}
        onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
        placeholder={placeholder}
        className="h-9 text-xs"
      />
    </div>
  );

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden mb-6">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between p-4 sm:p-5 hover:bg-muted transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-surface-2 text-muted-foreground flex items-center justify-center">
            <Settings className="h-4 w-4" />
          </div>
          <div className="text-left">
            <div className="font-semibold text-sm text-foreground">Team-wide signature settings</div>
            <div className="text-xs text-muted-foreground mt-0.5">
              Accolade banner · links · brand logos · social icons
            </div>
          </div>
        </div>
        <ChevronRight
          className={cn("h-4 w-4 text-muted-foreground transition-transform duration-200", open && "rotate-90")}
        />
      </button>

      {open && (
        <div className="border-t border-border p-5 space-y-6 bg-muted">
          {isLoading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading team settings…
            </div>
          ) : (
            <>
              {/* Default Office Location Addresses */}
              <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                <p className="text-xs font-semibold text-accent">
                  Default team office addresses
                </p>
                <div className="space-y-3">
                  {f(
                    "off_rolla",
                    "Rolla Office Address",
                    "office_rolla_addr",
                    "1043 Kingshighway, Rolla, MO 65401",
                  )}
                  {f(
                    "off_strob",
                    "St. Robert Office Address",
                    "office_strobert_addr",
                    "157 Saint Robert Blvd, St. Robert, MO 65584",
                  )}
                  {f(
                    "off_osage",
                    "Osage Beach Office Address",
                    "office_osage_addr",
                    "456 Shore Dr, Osage Beach, MO 65065",
                  )}
                </div>
              </div>

              {/* Accolade */}
              <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                <p className="text-xs font-semibold text-accent">
                  Header accolade banner
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {f("acc1", "Line 1 (Bold Highlight)", "accolade_line1", "#1 Real Estate Team in Missouri")}
                  {f("acc2", "Line 2 (Secondary Subtext)", "accolade_line2", "#18 in the Country by Sides")}
                </div>
              </div>

              {/* Links */}
              <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                <p className="text-xs font-semibold text-accent">
                  Destination links
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {f("web", "Website URL", "website_url")}
                  {f("val", "Home Valuation CTA URL", "valuation_url")}
                  {f("fb", "Facebook URL", "facebook_url")}
                  {f("ig", "Instagram URL", "instagram_url")}
                </div>
              </div>

              {/* Assets */}
              <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                <p className="text-xs font-semibold text-accent">
                  Brand asset URLs (permanent public HTTPS)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {f("logo", "Team Logo URL", "logo_url", "https://...")}
                  {f("ico-web", "Website Icon URL", "icon_web_url", "https://...")}
                  {f("ico-fb", "Facebook Icon URL", "icon_fb_url", "https://...")}
                  {f("ico-ig", "Instagram Icon URL", "icon_ig_url", "https://...")}
                </div>
              </div>

              {/* HTML Template Editor */}
              <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                <Label
                  htmlFor="html_template"
                  className="text-xs font-semibold text-foreground"
                >
                  HTML email base template
                </Label>
                <Textarea
                  id="html_template"
                  value={form.html_template ?? ""}
                  onChange={(e) => setForm((prev) => ({ ...prev, html_template: e.target.value }))}
                  placeholder="Enter base HTML email template..."
                  className="tabular-nums text-xs h-[260px] leading-relaxed"
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  className="bg-primary hover:opacity-90 text-primary-foreground font-medium text-xs gap-1.5"
                  onClick={handleSave}
                  disabled={saving}
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save team settings
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------
// Main Page
// ----------------------------------------------------------------
function SignaturesPage() {
  const { isAdmin, loading, roles } = useAuth();
  const qc = useQueryClient();

  const canAccess = isAdmin || roles.includes("marketing_coordinator");

  const getRosterFn = useServerFn(getSignatureRoster);
  const getConfigFn = useServerFn(getTeamConfig);
  const pushFn = useServerFn(pushSignatureToGmail);

  const [pushingAll, setPushingAll] = useState(false);
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "complete" | "attention">("all");

  const {
    data: roster = [],
    isLoading: rosterLoading,
    error: rosterError,
  } = useQuery({
    queryKey: ["signature-roster"],
    enabled: canAccess,
    queryFn: () => getRosterFn({ data: undefined }),
  });

  const { data: teamConfig } = useQuery({
    queryKey: ["signature-team-config"],
    enabled: canAccess,
    queryFn: () => getConfigFn({ data: undefined }),
  });

  const [selectedAgent, setSelectedAgent] = useState<AgentSig | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  // Keep selectedAgent synchronized with refreshed roster so edits remain visible
  useEffect(() => {
    if (selectedAgent && roster) {
      const fresh = (roster as AgentSig[]).find((a) => a.id === selectedAgent.id);
      if (fresh && fresh !== selectedAgent) {
        setSelectedAgent(fresh);
      }
    }
  }, [roster, selectedAgent]);

  const handlePushAll = async () => {
    const activeAgents = (roster as AgentSig[]).filter((a) => a.active);
    if (activeAgents.length === 0) {
      toast.error("No active agents found in the roster.");
      return;
    }
    setPushingAll(true);

    const BATCH_SIZE = 5;
    const allResults: Array<{
      id: string;
      name: string;
      status: "success" | "error";
      error?: string;
    }> = [];

    try {
      for (let i = 0; i < activeAgents.length; i += BATCH_SIZE) {
        const batch = activeAgents.slice(i, i + BATCH_SIZE);
        const ids = batch.map((a) => a.id);
        const currentCount = Math.min(i + BATCH_SIZE, activeAgents.length);
        toast.loading(`Pushing signatures: ${currentCount} / ${activeAgents.length}...`, {
          id: "push-all",
        });

        const results = await pushFn({
          data: { toolbox_agent_ids: ids },
        });

        allResults.push(...results);
      }

      const errors = allResults.filter((r) => r.status === "error");
      if (errors.length > 0) {
        toast.error(`Pushed with ${errors.length} error(s). Check roster for details.`, {
          id: "push-all",
        });
      } else {
        toast.success(`Successfully pushed all ${activeAgents.length} signatures to Gmail!`, {
          id: "push-all",
        });
      }
      qc.invalidateQueries({ queryKey: ["signature-roster"] });
    } catch (err: any) {
      toast.error(err.message ?? "Failed to push signatures.", { id: "push-all" });
    } finally {
      setPushingAll(false);
    }
  };

  const handleEditAgent = (agent: AgentSig) => {
    setSelectedAgent(agent);
    setSheetOpen(true);
  };

  const handleSaved = () => {
    qc.invalidateQueries({ queryKey: ["signature-roster"] });
  };

  if (loading) {
    return (
      <div className="p-8 text-muted-foreground flex items-center justify-center gap-2 text-sm min-h-[40vh]">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading signatures workspace…
      </div>
    );
  }
  if (!canAccess) return <Navigate to="/dashboard" />;

  const complete = (roster as AgentSig[]).filter((a) => sigCompleteness(a).complete).length;
  const total = (roster as AgentSig[]).length;
  const needAttention = total - complete;

  // Filter roster
  const filteredRoster = (roster as AgentSig[]).filter((agent) => {
    const isComplete = sigCompleteness(agent).complete;
    if (filterTab === "complete" && !isComplete) return false;
    if (filterTab === "attention" && isComplete) return false;

    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const nameMatch = agent.name?.toLowerCase().includes(q);
    const emailMatch = agent.email?.toLowerCase().includes(q);
    const titleMatch = agent.sig?.title?.toLowerCase().includes(q);
    return nameMatch || emailMatch || titleMatch;
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Page Header */}
      <PageHeader
        category="Brand & Identity"
        title="Email signatures"
        description="Everyone's Gmail signature, kept in one style. Fill in what's missing, then send them to Gmail."
        actions={
          <Button
            size="sm"
            disabled={pushingAll || rosterLoading || roster.length === 0}
            onClick={handlePushAll}
            className="bg-primary hover:opacity-90 text-primary-foreground font-medium text-xs gap-1.5"
          >
            {pushingAll ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Mail className="h-3.5 w-3.5" />
            )}
            Update everyone in Gmail
          </Button>
        }
      />

      {/* Team Settings Accordion */}
      <TeamConfigSection
        onChanged={() => qc.invalidateQueries({ queryKey: ["signature-team-config"] })}
      />

      {/* Agent Roster Card */}
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="text-base font-semibold">Agents</h2>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name or email"
                className="pl-8 text-xs h-8"
              />
            </div>
            <SegmentedControl
              label="Signature status"
              value={filterTab}
              onChange={setFilterTab}
              options={[
                { value: "all", label: "All", count: total },
                { value: "attention", label: "Missing details", count: needAttention },
                { value: "complete", label: "Ready", count: complete },
              ]}
            />
          </div>
        </div>

        {rosterLoading ? (
          <div className="p-12 text-center text-muted-foreground text-xs flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-accent" /> Loading agent roster…
          </div>
        ) : rosterError ? (
          <div className="p-8 text-center text-xs">
            <div className="text-danger font-semibold mb-1">Failed to load agent roster</div>
            <div className="text-muted-foreground text-xs tabular-nums">
              {(rosterError as any)?.message ?? String(rosterError)}
            </div>
          </div>
        ) : filteredRoster.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground text-xs">
            No agents found matching your current search or filter.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filteredRoster.map((agent) => {
              const fullName = agent.name || agent.email || "Unknown Agent";
              const lastPushed = agent.sig?.last_pushed_at;
              const pushStatus = agent.sig?.last_push_status;

              return (
                <div
                  key={agent.id}
                  className="p-4 flex flex-wrap items-center gap-3.5 hover:bg-muted transition-colors"
                >
                  {/* Avatar */}
                  <div className="h-9 w-9 rounded-full bg-surface-2 text-muted-foreground flex items-center justify-center text-xs font-semibold shrink-0">
                    {(agent.name?.[0] ?? agent.email?.[0] ?? "?").toUpperCase()}
                  </div>

                  {/* Name + email */}
                  <div className="flex-1 min-w-[170px]">
                    <div className="font-semibold text-xs text-foreground">{fullName}</div>
                    <div className="text-xs text-muted-foreground">{agent.email}</div>
                  </div>

                  {/* Gmail target */}
                  <div className="min-w-[170px] hidden md:block">
                    <div className="text-xs text-muted-foreground font-semibold">
                      Gmail target
                    </div>
                    <div className="text-xs mt-0.5 tabular-nums text-foreground truncate max-w-[170px]">
                      {agent.sig?.gmail_email ?? (
                        <span className="text-muted-foreground text-xs">not configured</span>
                      )}
                    </div>
                  </div>

                  {/* Phone quick-view */}
                  <div className="min-w-[120px] hidden lg:flex items-center gap-1.5">
                    <Phone className="h-3 w-3 text-muted-foreground shrink-0" />
                    <span className="text-xs text-foreground">
                      {agent.sig?.mobile_phone ?? (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
                    </span>
                  </div>

                  {/* Last push */}
                  <div className="min-w-[120px] hidden lg:block">
                    <div className="text-xs text-muted-foreground font-semibold">
                      Last deployed
                    </div>
                    <div className="flex items-center gap-1 mt-0.5">
                      {pushStatus === "success" && (
                        <CheckCircle className="h-3 w-3 text-success shrink-0" />
                      )}
                      {pushStatus === "error" && (
                        <AlertTriangle className="h-3 w-3 text-danger shrink-0" />
                      )}
                      <span className="text-xs text-muted-foreground">
                        {lastPushed
                          ? new Date(lastPushed).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "2-digit",
                          })
                          : "Never"}
                      </span>
                    </div>
                  </div>

                  {/* Completeness */}
                  <div className="shrink-0">
                    <CompletenessBadge agent={agent} />
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 shrink-0 ml-auto">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs gap-1.5 border-border"
                      onClick={() => handleEditAgent(agent)}
                    >
                      <Eye className="h-3 w-3 text-muted-foreground" />
                      Configure & preview
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Agent editor sheet */}
      <AgentSheet
        agent={selectedAgent}
        team={(teamConfig as TeamConfig) ?? null}
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSaved={handleSaved}
      />
    </div>
  );
}
