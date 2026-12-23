import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AccessGate } from "@/components/agent-page";
import { AgentFormPage, Choices, Field, FormSection, FormSent } from "@/components/agent-form";
import { SegmentedControl } from "@/components/segmented-control";
import { useAgentDetails } from "@/hooks/use-agent-details";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { verifyToolboxCode } from "@/lib/toolbox-public.functions";
import { cn } from "@/lib/utils";

const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"] as const;

export const Route = createFileRoute("/closing-gift")({
  ssr: false,
  component: ClosingGiftRequestPage,
  head: () => ({
    meta: [
      { title: "Closing gift — MSREG Hub" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

const TOOLBOX_TOKEN_KEY = "msreg-toolbox-token";

type Shirt = { size: string; color: string };

function ClosingGiftRequestPage() {
  // The same team code opens the Hub, so anyone who has entered it is already in
  const [unlocked, setUnlocked] = useState(() => {
    try {
      return !!localStorage.getItem(TOOLBOX_TOKEN_KEY);
    } catch {
      return false;
    }
  });
  const [missing, setMissing] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);

  const { name: agentName, setName: setAgentName, remember } = useAgentDetails();
  const [clientFirst, setClientFirst] = useState("");
  const [clientLast, setClientLast] = useState("");
  const [closingDate, setClosingDate] = useState("");
  const [closingLocation, setClosingLocation] = useState<"rolla" | "str" | "osage_beach" | "">("");
  const [comments, setComments] = useState("");
  const [shirtCount, setShirtCount] = useState<1 | 2 | 3>(1);
  const [shirts, setShirts] = useState<Shirt[]>([{ size: "", color: "" }]);

  const { data: inventory = [] } = useQuery({
    queryKey: ["closing-gift-inventory", unlocked],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("closing_gift_inventory")
        .select("size,color,color_hex,quantity_available")
        .order("size")
        .order("color");
      if (error) throw error;
      return data ?? [];
    },
    enabled: unlocked,
  });

  const colors = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of inventory) if (!map.has(r.color)) map.set(r.color, r.color_hex);
    return Array.from(map.entries()).map(([color, hex]) => ({ color, hex }));
  }, [inventory]);

  function availableQty(size: string, color: string): number {
    return inventory.find((r) => r.size === size && r.color === color)?.quantity_available ?? 0;
  }
  function sizeHasAnyStock(size: string): boolean {
    return inventory.some((r) => r.size === size && r.quantity_available > 0);
  }

  function setShirtField(idx: number, field: keyof Shirt, value: string) {
    setShirts((prev) => {
      const next = prev.map((s, i) => (i === idx ? { ...s, [field]: value } : s));
      if (field === "size") next[idx].color = "";
      return next;
    });
  }

  function setCount(n: 1 | 2 | 3) {
    setShirtCount(n);
    setShirts((prev) => {
      const next = prev.slice(0, n);
      while (next.length < n) next.push({ size: "", color: "" });
      return next;
    });
  }

  const verifyCode = useServerFn(verifyToolboxCode);

  async function handleUnlock(code: string) {
    const { token } = await verifyCode({ data: { code } });
    try {
      localStorage.setItem(TOOLBOX_TOKEN_KEY, token);
    } catch {
      /* Private browsing: they'll enter the code again next time */
    }
    setUnlocked(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Text fields are checked by the browser; these are the choices it can't check
    if (!closingLocation || shirts.some((s) => !s.size || !s.color)) {
      setMissing(true);
      toast.error(
        closingLocation
          ? "Pick a size and color for every shirt."
          : "Pick the office where the closing is.",
      );
      return;
    }
    setBusy(true);
    try {
      const sizes = Array.from(new Set(shirts.map((s) => s.size)));
      const colorsToFetch = Array.from(new Set(shirts.map((s) => s.color)));
      const { data: inv, error: invErr } = await supabase
        .from("closing_gift_inventory")
        .select("id,size,color,color_hex,quantity_available")
        .in("size", sizes)
        .in("color", colorsToFetch);
      if (invErr) throw invErr;

      const tally = new Map<string, number>();
      for (const s of shirts) {
        const key = `${s.size}|${s.color}`;
        tally.set(key, (tally.get(key) ?? 0) + 1);
      }
      const invByKey = new Map<string, any>();
      for (const row of inv ?? []) {
        invByKey.set(`${row.size}|${row.color}`, row);
      }

      const enrichedShirts: Array<{ size: string; color: string; color_hex: string }> = [];
      for (const [key, count] of tally.entries()) {
        const row = invByKey.get(key);
        if (!row)
          throw new Error(`${key.replace("|", " ")} just sold out. Pick another size or color.`);
        if (row.quantity_available < count) {
          throw new Error(
            `There aren't enough ${row.size} ${row.color} shirts left. Pick another size or color.`,
          );
        }
      }
      for (const s of shirts) {
        const row = invByKey.get(`${s.size}|${s.color}`);
        enrichedShirts.push({ size: s.size, color: s.color, color_hex: row.color_hex });
      }

      const { error: insErr } = await supabase.from("closing_gift_requests").insert({
        agent_name: agentName.trim(),
        client_first_name: clientFirst.trim(),
        client_last_name: clientLast.trim(),
        closing_date: closingDate,
        closing_location: closingLocation,
        comments: comments.trim() || null,
        shirts: enrichedShirts,
        status: "pending",
      });
      if (insErr) throw insErr;

      for (const [key, count] of tally.entries()) {
        const row = invByKey.get(key);
        const { error: updErr } = await supabase
          .from("closing_gift_inventory")
          .update({ quantity_available: row.quantity_available - count })
          .eq("id", row.id);
        if (updErr) throw updErr;
      }

      remember();
      setSubmitted(true);
      window.scrollTo({ top: 0 });
    } catch (err: any) {
      toast.error(err?.message || "Your order wasn't sent. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!unlocked) {
    return (
      <AccessGate
        title="Closing gifts"
        description="Order shirts for a client closing."
        submitLabel="Continue"
        onSubmit={handleUnlock}
      />
    );
  }

  if (submitted) {
    return (
      <FormSent
        title={`${clientFirst} ${clientLast}'s gift is ordered`}
        againLabel="Order another"
        onAgain={() => {
          setSubmitted(false);
          setMissing(false);
          setClientFirst("");
          setClientLast("");
          setClosingDate("");
          setClosingLocation("");
          setComments("");
          setCount(1);
          setShirts([{ size: "", color: "" }]);
        }}
      >
        <p>The shirts are set aside and the order is with Client Care.</p>
      </FormSent>
    );
  }

  return (
    <AgentFormPage
      title="Closing gift"
      heading="Order a closing gift"
      intro="Choose shirts for your client. Client Care puts the gift together before closing."
    >
      <form onSubmit={handleSubmit} className="space-y-10">
        <FormSection title="The closing">
          <Field id="cfirst" label="Client's first name">
            <Input
              id="cfirst"
              value={clientFirst}
              onChange={(e) => setClientFirst(e.target.value)}
              required
              autoComplete="off"
              className="h-11"
            />
          </Field>
          <Field id="clast" label="Client's last name">
            <Input
              id="clast"
              value={clientLast}
              onChange={(e) => setClientLast(e.target.value)}
              required
              autoComplete="off"
              className="h-11"
            />
          </Field>
          <Field id="cdate" label="Closing date">
            <Input
              id="cdate"
              type="date"
              value={closingDate}
              onChange={(e) => setClosingDate(e.target.value)}
              required
              className="h-11"
            />
          </Field>
          <Field id="agent" label="Your name">
            <Input
              id="agent"
              value={agentName}
              onChange={(e) => setAgentName(e.target.value)}
              required
              autoComplete="name"
              className="h-11"
            />
          </Field>
          <Choices
            legend="Which office?"
            type="radio"
            options={[
              { value: "rolla", label: "Rolla" },
              { value: "str", label: "St. Robert" },
              { value: "osage_beach", label: "Osage Beach" },
            ]}
            selected={[closingLocation]}
            onToggle={setClosingLocation}
            error={missing && !closingLocation && "Pick the office where the closing is."}
          />
        </FormSection>

        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold leading-snug">Shirts</h2>
            <SegmentedControl
              label="Number of shirts"
              value={String(shirtCount) as "1" | "2" | "3"}
              onChange={(n) => setCount(Number(n) as 1 | 2 | 3)}
              options={[
                { value: "1", label: "1 shirt" },
                { value: "2", label: "2 shirts" },
                { value: "3", label: "3 shirts" },
              ]}
            />
          </div>

          <div className="mt-5 space-y-8">
            {shirts.map((shirt, idx) => (
              <ShirtPicker
                key={idx}
                title={shirts.length > 1 ? `Shirt ${idx + 1}` : undefined}
                shirt={shirt}
                colors={colors}
                sizeInStock={sizeHasAnyStock}
                quantity={availableQty}
                onChange={(field, value) => setShirtField(idx, field, value)}
                missing={missing}
              />
            ))}
          </div>
        </section>

        <Field id="ccomments" label="Anything we should know?" optional>
          <Textarea
            id="ccomments"
            value={comments}
            onChange={(e) => setComments(e.target.value)}
            placeholder="Who's picking it up, or what the client likes"
            rows={2}
          />
        </Field>

        <Button type="submit" size="lg" disabled={busy} className="w-full sm:w-auto">
          {busy ? "Ordering…" : "Order gift"}
        </Button>
      </form>
    </AgentFormPage>
  );
}

function ShirtPicker({
  title,
  shirt,
  colors,
  sizeInStock,
  quantity,
  onChange,
  missing,
}: {
  title?: string;
  shirt: Shirt;
  colors: Array<{ color: string; hex: string }>;
  sizeInStock: (size: string) => boolean;
  quantity: (size: string, color: string) => number;
  onChange: (field: keyof Shirt, value: string) => void;
  missing: boolean;
}) {
  const option =
    "min-h-11 cursor-pointer rounded-md border text-sm font-medium transition-[background-color,border-color,scale] active:scale-[0.97] disabled:cursor-not-allowed disabled:text-text-muted disabled:line-through disabled:active:scale-100";
  const on = "border-accent bg-accent-subtle";
  const off = "border-border bg-surface-1 enabled:hover:border-text-muted";
  const inStock = colors.filter(({ color }) => shirt.size && quantity(shirt.size, color) > 0);

  return (
    <div className="space-y-4">
      {title && <h3 className="text-base font-semibold">{title}</h3>}
      <div role="group" aria-label={`${title ?? "Shirt"} size`}>
        <p className="mb-1.5 text-sm font-medium">Size</p>
        <div className="flex flex-wrap gap-2">
          {SIZES.map((size) => (
            <button
              key={size}
              type="button"
              disabled={!sizeInStock(size)}
              title={sizeInStock(size) ? undefined : "Out of stock"}
              aria-pressed={shirt.size === size}
              onClick={() => onChange("size", size)}
              className={cn(option, "min-w-13 px-3", shirt.size === size ? on : off)}
            >
              {size}
            </button>
          ))}
        </div>
        {missing && !shirt.size && (
          <p role="alert" className="mt-1.5 text-sm text-danger">
            Pick a size.
          </p>
        )}
      </div>
      {shirt.size && (
        <div role="group" aria-label={`${title ?? "Shirt"} color`}>
          <p className="mb-1.5 text-sm font-medium">Color</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {inStock.map(({ color, hex }) => (
              <button
                key={color}
                type="button"
                aria-pressed={shirt.color === color}
                onClick={() => onChange("color", color)}
                className={cn(
                  option,
                  "flex items-center gap-2.5 px-3 text-left",
                  shirt.color === color ? on : off,
                )}
              >
                <span
                  className="h-5 w-5 shrink-0 rounded-full border border-border"
                  style={{ backgroundColor: hex }}
                  aria-hidden
                />
                <span className="min-w-0 truncate">{color}</span>
                <span className="ml-auto shrink-0 font-normal tabular-nums text-muted-foreground">
                  {quantity(shirt.size, color)} left
                </span>
              </button>
            ))}
          </div>
          {missing && !shirt.color && (
            <p role="alert" className="mt-1.5 text-sm text-danger">
              Pick a color.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
