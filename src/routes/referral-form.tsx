import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AgentFormPage, Choices, Field, FormSection, FormSent } from "@/components/agent-form";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAgentDetails } from "@/hooks/use-agent-details";
import {
  submitOutboundReferral,
  type SubmitOutboundReferralInput,
} from "@/lib/referrals.functions";

export const Route = createFileRoute("/referral-form")({
  ssr: false,
  component: OutboundReferralPage,
  head: () => ({
    meta: [
      { title: "Send a referral — MSREG Hub" },
      {
        name: "description",
        content: "Submit outbound referral information sheet to Client Care.",
      },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

const TIMELINES = [
  "Immediate (< 30 Days)",
  "30 – 60 Days",
  "60 – 90 Days",
  "3 – 6 Months",
  "6+ Months / Long Term",
];

const TIMELINE_LABEL: Record<string, string> = {
  "Immediate (< 30 Days)": "Within 30 days",
  "30 – 60 Days": "30 to 60 days",
  "60 – 90 Days": "60 to 90 days",
  "3 – 6 Months": "3 to 6 months",
  "6+ Months / Long Term": "6 months or more",
};

function OutboundReferralPage() {
  const submitFn = useServerFn(submitOutboundReferral);

  // Form State
  const {
    name: agentName,
    setName: setAgentName,
    email: agentEmail,
    setEmail: setAgentEmail,
    remember,
  } = useAgentDetails();
  const [missingTimeline, setMissingTimeline] = useState(false);
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [transactionType, setTransactionType] = useState<"buying" | "selling" | "both">("buying");
  const [timeline, setTimeline] = useState("");

  // Conditional fields
  const [buyingArea, setBuyingArea] = useState("");
  const [buyingBudget, setBuyingBudget] = useState("");
  const [buyingCriteria, setBuyingCriteria] = useState("");
  const [sellingAddress, setSellingAddress] = useState("");

  // Brokerage & Agent
  const [assignedAgent, setAssignedAgent] = useState("");
  const [brokerAddress, setBrokerAddress] = useState("");
  const [brokerEmail, setBrokerEmail] = useState("");
  const [brokerPhone, setBrokerPhone] = useState("");

  // Notes
  const [notes, setNotes] = useState("");

  // Submission State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedData, setSubmittedData] = useState<SubmitOutboundReferralInput | null>(null);

  const isBuying = transactionType === "buying" || transactionType === "both";
  const isSelling = transactionType === "selling" || transactionType === "both";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!timeline.trim()) {
      setMissingTimeline(true);
      document.getElementById("timeline")?.focus();
      return;
    }

    const payload: SubmitOutboundReferralInput = {
      agent_name: agentName.trim(),
      agent_email: agentEmail.trim() || undefined,
      client_name: clientName.trim(),
      client_phone: clientPhone.trim(),
      client_email: clientEmail.trim() || undefined,
      transaction_type: transactionType,
      timeline: timeline.trim(),
      buying_area: isBuying ? buyingArea.trim() || undefined : undefined,
      buying_budget: isBuying ? buyingBudget.trim() || undefined : undefined,
      buying_criteria: isBuying ? buyingCriteria.trim() || undefined : undefined,
      selling_address: isSelling ? sellingAddress.trim() || undefined : undefined,
      assigned_agent: assignedAgent.trim() || undefined,
      broker_address: brokerAddress.trim() || undefined,
      broker_email: brokerEmail.trim() || undefined,
      broker_phone: brokerPhone.trim() || undefined,
      notes: notes.trim() || undefined,
    };

    setIsSubmitting(true);
    try {
      const res = await submitFn({ data: payload });
      if (res.ok) {
        setSubmittedData(payload);
        remember();
        window.scrollTo({ top: 0 });
      }
    } catch (err: any) {
      console.error("Submission failed:", err);
      toast.error(err.message || "The referral wasn't sent. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setClientName("");
    setClientPhone("");
    setClientEmail("");
    setTimeline("");
    setBuyingArea("");
    setBuyingBudget("");
    setBuyingCriteria("");
    setSellingAddress("");
    setAssignedAgent("");
    setBrokerAddress("");
    setBrokerEmail("");
    setBrokerPhone("");
    setNotes("");
    setSubmittedData(null);
    setMissingTimeline(false);
    window.scrollTo({ top: 0 });
  };

  if (submittedData) {
    return (
      <FormSent
        title={`${submittedData.client_name}'s referral is with Client Care`}
        againLabel="Send another"
        onAgain={handleReset}
        extra={
          <CopyButton
            text={() => referralSummary(submittedData)}
            label="Copy summary for FUB"
            size="default"
            className="mt-6"
          />
        }
      >
        <p>
          They'll contact {submittedData.assigned_agent || "an agent in that market"} and set up the
          referral agreement.
        </p>
      </FormSent>
    );
  }

  return (
    <AgentFormPage
      title="Outbound referral"
      heading="Refer a client to another market"
      intro="Client Care contacts the receiving agent and sets up the referral agreement."
    >
      <form onSubmit={handleSubmit} className="space-y-10">
        <FormSection title="Your client">
          <Field id="client-name" label="Name">
            <Input
              id="client-name"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              autoComplete="off"
              className="h-11"
            />
          </Field>
          <Field id="client-phone" label="Phone">
            <Input
              id="client-phone"
              required
              type="tel"
              value={clientPhone}
              onChange={(e) => setClientPhone(e.target.value)}
              autoComplete="off"
              className="h-11"
            />
          </Field>
          <Field id="client-email" label="Email" optional wide>
            <Input
              id="client-email"
              type="email"
              value={clientEmail}
              onChange={(e) => setClientEmail(e.target.value)}
              autoComplete="off"
              className="h-11"
            />
          </Field>
        </FormSection>

        <FormSection title="Their move">
          <Choices
            legend="Are they buying or selling?"
            type="radio"
            options={[
              { value: "buying", label: "Buying" },
              { value: "selling", label: "Selling" },
              { value: "both", label: "Both" },
            ]}
            selected={[transactionType]}
            onToggle={setTransactionType}
          />
          <Choices
            legend="When?"
            type="radio"
            options={TIMELINES.map((t) => ({ value: t, label: TIMELINE_LABEL[t] }))}
            selected={[timeline]}
            onToggle={(t) => {
              setTimeline(t);
              setMissingTimeline(false);
            }}
          />
          <Field
            id="timeline"
            label="Or describe the timing"
            error={missingTimeline && "Pick a time frame above, or describe it here."}
            wide
          >
            <Input
              id="timeline"
              placeholder="Under contract, moving by July 1"
              value={TIMELINES.includes(timeline) ? "" : timeline}
              onChange={(e) => {
                setTimeline(e.target.value);
                setMissingTimeline(false);
              }}
              aria-invalid={missingTimeline}
              className="h-11"
            />
          </Field>
          {isSelling && (
            <Field id="selling-address" label="Address they're selling" optional wide>
              <Input
                id="selling-address"
                value={sellingAddress}
                onChange={(e) => setSellingAddress(e.target.value)}
                className="h-11"
              />
            </Field>
          )}
          {isBuying && (
            <>
              <Field id="buying-area" label="Where they're looking" optional>
                <Input
                  id="buying-area"
                  placeholder="City, state, neighborhood"
                  value={buyingArea}
                  onChange={(e) => setBuyingArea(e.target.value)}
                  className="h-11"
                />
              </Field>
              <Field id="buying-budget" label="Budget" optional>
                <Input
                  id="buying-budget"
                  placeholder="$450k to $600k, pre-approved"
                  value={buyingBudget}
                  onChange={(e) => setBuyingBudget(e.target.value)}
                  className="h-11"
                />
              </Field>
              <Field id="buying-criteria" label="What they want in a home" optional wide>
                <Textarea
                  id="buying-criteria"
                  rows={3}
                  placeholder="3 bedrooms, one story, fenced yard"
                  value={buyingCriteria}
                  onChange={(e) => setBuyingCriteria(e.target.value)}
                />
              </Field>
            </>
          )}
        </FormSection>

        <FormSection
          title="Receiving agent"
          description="Leave this blank and Client Care will find someone."
        >
          <Field id="assigned-agent" label="Agent" optional>
            <Input
              id="assigned-agent"
              value={assignedAgent}
              onChange={(e) => setAssignedAgent(e.target.value)}
              autoComplete="off"
              className="h-11"
            />
          </Field>
          {assignedAgent.trim() && (
            <>
              <Field id="broker-phone" label="Phone" optional>
                <Input
                  id="broker-phone"
                  type="tel"
                  value={brokerPhone}
                  onChange={(e) => setBrokerPhone(e.target.value)}
                  autoComplete="off"
                  className="h-11"
                />
              </Field>
              <Field id="broker-email" label="Email" optional>
                <Input
                  id="broker-email"
                  type="email"
                  value={brokerEmail}
                  onChange={(e) => setBrokerEmail(e.target.value)}
                  autoComplete="off"
                  className="h-11"
                />
              </Field>
              <Field id="broker-address" label="Brokerage address" optional>
                <Input
                  id="broker-address"
                  value={brokerAddress}
                  onChange={(e) => setBrokerAddress(e.target.value)}
                  autoComplete="off"
                  className="h-11"
                />
              </Field>
            </>
          )}
        </FormSection>

        <FormSection title="You">
          <Field id="agent-name" label="Your name">
            <Input
              id="agent-name"
              required
              value={agentName}
              onChange={(e) => setAgentName(e.target.value)}
              autoComplete="name"
              className="h-11"
            />
          </Field>
          <Field id="agent-email" label="Your email" optional hint="We'll send you a copy.">
            <Input
              id="agent-email"
              type="email"
              value={agentEmail}
              onChange={(e) => setAgentEmail(e.target.value)}
              autoComplete="email"
              className="h-11"
            />
          </Field>
          <Field
            id="notes"
            label="Notes"
            optional
            hint="Referral fee, best time to call, anything that helps."
            wide
          >
            <Textarea
              id="notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
        </FormSection>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
          <Button type="submit" size="lg" disabled={isSubmitting} className="w-full sm:w-auto">
            {isSubmitting ? "Sending…" : "Send to Client Care"}
          </Button>
          <p className="text-sm text-text-secondary">
            Questions?{" "}
            <a
              href="mailto:clientcare@mattsmithrealestategroup.com"
              className="text-accent underline-offset-4 hover:underline"
            >
              Email Client Care
            </a>
          </p>
        </div>
      </form>
    </AgentFormPage>
  );
}

/** Plain text for pasting into Follow Up Boss. */
function referralSummary(data: SubmitOutboundReferralInput) {
  return [
    `Outbound referral: ${data.client_name}`,
    `Referring Agent: ${data.agent_name} (${data.agent_email || "N/A"})`,
    `Client Phone: ${data.client_phone}`,
    `Client Email: ${data.client_email || "N/A"}`,
    `Transaction: ${data.transaction_type.toUpperCase()}`,
    `Expected Timeline: ${data.timeline}`,
    data.buying_area ? `Target Area: ${data.buying_area}` : null,
    data.buying_budget ? `Budget: ${data.buying_budget}` : null,
    data.buying_criteria ? `Wishlist: ${data.buying_criteria}` : null,
    data.selling_address ? `Selling Address: ${data.selling_address}` : null,
    data.assigned_agent ? `Destination Agent: ${data.assigned_agent}` : null,
    data.broker_address ? `Broker Address: ${data.broker_address}` : null,
    data.notes ? `Notes: ${data.notes}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}
