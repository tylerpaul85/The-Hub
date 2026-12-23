import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Upload, X } from "lucide-react";
import { AgentFormPage, Choices, Field, FormSection, FormSent } from "@/components/agent-form";
import { useAgentDetails } from "@/hooks/use-agent-details";
import { checkRateLimit } from "@/lib/audit.functions";

const ALLOWED_UPLOAD_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const ALLOWED_UPLOAD_EXT = /\.(jpe?g|png|webp|pdf|docx?)$/i;

export const Route = createFileRoute("/request")({
  ssr: false,
  component: PublicRequestPage,
  head: () => ({
    meta: [
      { title: "Marketing request — MSREG Hub" },
      {
        name: "description",
        content: "Submit a marketing request to the MSREG Marketing Department.",
      },
    ],
  }),
});

const REQUEST_TYPES = [
  "Listing Graphics",
  "Just Sold Post",
  "Headshot Needed",
  "Video Edit",
  "Email Blast",
  "Event Flyer",
  "Bio Update",
  "Featured Listing",
  "Other",
] as const;

const schema = z.object({
  agent_name: z.string().trim().min(1, "Required").max(120),
  agent_email: z.string().trim().email("Invalid email").max(255),
  request_types: z.array(z.string()).min(1, "Pick at least one"),
  scope: z.enum(["personal", "listing"]),
  property_address: z.string().trim().max(300).optional(),
  deadline: z.string().optional(),
  description: z.string().trim().min(1, "Required").max(4000),
  priority: z.enum(["low", "normal", "high"]),
  copy_notes: z.string().trim().max(4000).optional(),
});

const sb = supabase as any;

function PublicRequestPage() {
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const {
    name: agentName,
    setName: setAgentName,
    email: agentEmail,
    setEmail: setAgentEmail,
    remember,
  } = useAgentDetails();
  const [types, setTypes] = useState<string[]>([]);
  const [scope, setScope] = useState<"personal" | "listing">("personal");
  const [address, setAddress] = useState("");
  const [deadline, setDeadline] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<"low" | "normal" | "high">("normal");
  const [copyNotes, setCopyNotes] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const checkLimit = useServerFn(checkRateLimit);

  const toggleType = (t: string) =>
    setTypes((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (types.length === 0) {
      setMissing(true);
      document.getElementById("request-types")?.scrollIntoView({ block: "center" });
      return;
    }
    const parsed = schema.safeParse({
      agent_name: agentName,
      agent_email: agentEmail,
      request_types: types,
      scope,
      property_address: scope === "listing" ? address : undefined,
      deadline: deadline || undefined,
      description,
      priority,
      copy_notes: copyNotes || undefined,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Please check the form");
      return;
    }
    if (scope === "listing" && !address.trim()) {
      toast.error("Property address is required for listing/transaction requests");
      return;
    }
    const closingGiftPayload: any = null;
    setBusy(true);
    try {
      // Rate-limit: 5 submissions / hour per IP.
      const limit = await checkLimit({
        data: { bucket: "marketing_request", window_seconds: 3600, max: 5 },
      }).catch(() => ({ allowed: true }));
      if (!limit.allowed) {
        toast.error("Too many requests from your network. Please try again later.");
        setBusy(false);
        return;
      }
      const fileUrls: string[] = [];

      // SECURITY: Enforce server-side upload constraints
      if (files.length > 5) {
        toast.error("Maximum 5 files allowed per submission.");
        setBusy(false);
        return;
      }
      const totalBytes = files.reduce((s, f) => s + f.size, 0);
      if (totalBytes > 50 * 1024 * 1024) {
        toast.error("Total upload size must be under 50MB.");
        setBusy(false);
        return;
      }

      // Extension → safe MIME mapping (never trust browser-supplied file.type)
      const EXT_TO_MIME: Record<string, string> = {
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        png: "image/png",
        webp: "image/webp",
        pdf: "application/pdf",
        doc: "application/msword",
        docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      };

      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) {
          toast.error(`"${file.name}" is over 25MB`);
          setBusy(false);
          return;
        }
        const ext = (file.name.split(".").pop() ?? "").toLowerCase();
        const safeMime = EXT_TO_MIME[ext];
        if (!safeMime || !ALLOWED_UPLOAD_EXT.test(file.name)) {
          toast.error(`"${file.name}" is not an allowed file type (JPG, PNG, WEBP, PDF, DOC).`);
          setBusy(false);
          return;
        }
        const safeName = file.name
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, "_")
          .slice(0, 80);
        const key = `incoming/${crypto.randomUUID()}-${safeName}`;
        const { error: upErr } = await supabase.storage
          .from("marketing-request-uploads")
          // Use extension-derived MIME — never trust browser-supplied file.type
          .upload(key, file, { contentType: safeMime });
        if (upErr) throw upErr;
        fileUrls.push(key);
      }
      const { error } = await sb.from("marketing_requests").insert({
        agent_name: parsed.data.agent_name,
        agent_email: parsed.data.agent_email,
        request_types: parsed.data.request_types,
        scope: parsed.data.scope,
        property_address: parsed.data.property_address ?? null,
        deadline: parsed.data.deadline ?? null,
        description: parsed.data.description,
        priority: parsed.data.priority,
        copy_notes: parsed.data.copy_notes ?? null,
        file_urls: fileUrls,
        closing_gift: closingGiftPayload,
      });
      if (error) throw error;
      remember();
      setSubmitted(true);
      window.scrollTo({ top: 0 });
    } catch (err: any) {
      toast.error(err?.message ?? "Your request wasn't sent. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setSubmitted(false);
    setTypes([]);
    setScope("personal");
    setAddress("");
    setDeadline("");
    setDescription("");
    setPriority("normal");
    setCopyNotes("");
    setFiles([]);
  };

  if (submitted) {
    return (
      <FormSent title="Marketing has your request" againLabel="Send another" onAgain={reset}>
        <p>
          The team will review it and send updates to{" "}
          <span className="font-medium text-foreground">{agentEmail}</span>.
        </p>
      </FormSent>
    );
  }

  return (
    <AgentFormPage
      title="Marketing request"
      heading="Ask marketing for something"
      intro="Graphics, flyers, video edits, headshots. Tell us what you need and when, and we'll take it from there."
    >
      <form onSubmit={onSubmit} className="space-y-10">
        <FormSection title="What do you need?">
          <div id="request-types" className="sm:col-span-2">
            <Choices
              legend="Pick everything that applies"
              type="checkbox"
              options={REQUEST_TYPES.map((t) => ({ value: t, label: t }))}
              selected={types}
              onToggle={(t) => {
                toggleType(t);
                setMissing(false);
              }}
              error={missing && "Pick at least one so the right person gets this."}
            />
          </div>
          <Choices
            legend="What is it for?"
            type="radio"
            columns="sm:grid-cols-2"
            options={[
              { value: "personal", label: "Me", description: "My bio, headshot or social" },
              { value: "listing", label: "A listing", description: "A property or transaction" },
            ]}
            selected={[scope]}
            onToggle={setScope}
          />
          {scope === "listing" && (
            <Field id="address" label="Property address" wide>
              <Input
                id="address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                maxLength={300}
                required
                placeholder="1234 Heritage Way, Rolla"
                className="h-11"
              />
            </Field>
          )}
          <Field
            id="description"
            label="Describe it"
            hint="Who it's for, the size or format, and anything you've seen that you like."
            wide
          >
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              maxLength={4000}
              required
            />
          </Field>
          <Field id="copy" label="Words to include" optional wide>
            <Textarea
              id="copy"
              value={copyNotes}
              onChange={(e) => setCopyNotes(e.target.value)}
              rows={2}
              maxLength={4000}
              placeholder="Headline, dates, open house times, price"
            />
          </Field>
          <Field
            id="files"
            label="Photos or examples"
            optional
            hint="Up to 5 files, 25 MB each. JPG, PNG, WebP, PDF or Word."
            wide
          >
            <label
              htmlFor="files"
              className="relative flex min-h-20 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-border bg-surface-1 px-4 text-sm font-medium transition-colors hover:border-text-muted has-focus-visible:outline-2 has-focus-visible:outline-ring"
            >
              <Upload className="h-4 w-4 text-muted-foreground" aria-hidden />
              Choose files or drop them here
              <input
                id="files"
                type="file"
                multiple
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
                accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx"
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>
            {files.length > 0 && (
              <ul className="space-y-1">
                {files.map((file, i) => (
                  <li key={`${file.name}-${i}`} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 truncate">{file.name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      aria-label={`Remove ${file.name}`}
                      onClick={() => setFiles(files.filter((_, other) => other !== i))}
                    >
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Field>
        </FormSection>

        <FormSection title="When do you need it?">
          <Field id="deadline" label="Date" optional>
            <Input
              id="deadline"
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="h-11"
            />
          </Field>
          <Choices
            legend="How urgent is it?"
            type="radio"
            options={[
              { value: "low", label: "No hurry" },
              { value: "normal", label: "Normal" },
              { value: "high", label: "Rush" },
            ]}
            selected={[priority]}
            onToggle={setPriority}
          />
        </FormSection>

        <FormSection title="Where should we send updates?">
          <Field id="agent-name" label="Your name">
            <Input
              id="agent-name"
              value={agentName}
              onChange={(e) => setAgentName(e.target.value)}
              maxLength={120}
              required
              autoComplete="name"
              className="h-11"
            />
          </Field>
          <Field id="agent-email" label="Your email">
            <Input
              id="agent-email"
              type="email"
              value={agentEmail}
              onChange={(e) => setAgentEmail(e.target.value)}
              maxLength={255}
              required
              autoComplete="email"
              className="h-11"
            />
          </Field>
        </FormSection>

        <Button type="submit" size="lg" disabled={busy} className="w-full sm:w-auto">
          {busy ? "Sending…" : "Send request"}
        </Button>
      </form>
    </AgentFormPage>
  );
}
