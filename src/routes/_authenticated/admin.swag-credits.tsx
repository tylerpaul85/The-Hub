/* eslint-disable @typescript-eslint/no-explicit-any */
import { createFileRoute, Navigate } from "@tanstack/react-router";
import React, { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Ticket,
  Plus,
  RefreshCw,
  Eye,
  EyeOff,
  Copy,
  Check,
  AlertTriangle,
  Search,
  Ban,
  Calendar,
  Mail,
  User,
  Users,
  Award,
  Sparkles,
  ExternalLink,
  RotateCcw,
  Send,
} from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  getSwagCredits as getSwagCreditsFn,
  issueSwagCredit as issueSwagCreditFn,
  revokeSwagCredit as revokeSwagCreditFn,
  syncSwagCreditBalances as syncSwagCreditBalancesFn,
  checkShopifyConfig as checkShopifyConfigFn,
  sendSwagCreditReminders as sendSwagCreditRemindersFn,
} from "@/lib/shopify-swag-credits.functions";
import { confirmAction } from "@/components/confirm-action";

export const Route = createFileRoute("/_authenticated/admin/swag-credits")({
  component: AdminSwagCreditsPage,
  head: () => ({ meta: [{ title: "Swag credits — MSREG Hub" }] }),
});

interface SwagCredit {
  id: string;
  agent_name: string;
  recipient_email?: string | null;
  amount: number;
  balance: number;
  reason: string;
  shopify_gift_card_id: number;
  gift_card_code: string;
  status: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  creator: { id: string; email: string } | null;
}

interface ToolboxAgent {
  id: string;
  name: string;
  email: string | null;
  active: boolean;
}

type CreditType = "welcome" | "agent_level" | "other";

const WELCOME_TEMPLATE = `Hey!
Here is your swag credit gift card code - {{code}}
You can access the from the hub or using this url www.msregswag.com
Let me know if you have any questions!`;

const AGENT_LEVEL_TEMPLATE = (validThrough: string, amount: string) => `Hey!
Here's your $${amount || "100"} gift code for swag credit: {{code}}
You can use this anytime at www.msregswag.com. This credit is valid through ${validThrough || "____"}. At that time, you will receive another $100 credit if you are agent level 2 or higher.
Let me know if you have any questions!`;

const OTHER_TEMPLATE = `Hey!
Here is your swag credit gift card code - {{code}}
You can access the from the hub or using this url www.msregswag.com
Let me know if you have any questions!`;

const REMINDER_DEFAULT_SUBJECT = "Reminder: You have {{balance}} in MSREG Swag Store Credit!";

const REMINDER_DEFAULT_BODY = `Hey {{first_name}}!
Just a friendly reminder that you have {{balance}} in MSREG Swag Store credit available to spend!

Your gift card code is: {{code}}

You can shop anytime from the Agent Hub or directly at www.msregswag.com.
Let me know if you have any questions!`;

function AdminSwagCreditsPage() {
  const { isAdmin, roles, loading: authLoading } = useAuth();
  const isMarketing = roles?.includes("marketing_coordinator");
  const canAccess = isAdmin || isMarketing;

  const qc = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "revoked" | "expired">("all");
  const [isIssueOpen, setIsIssueOpen] = useState(false);
  const [revealedCodes, setRevealedCodes] = useState<Record<string, boolean>>({});
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  // Reminder Dialog State
  const [isReminderOpen, setIsReminderOpen] = useState(false);
  const [includeUnspent, setIncludeUnspent] = useState(true);
  const [includePartial, setIncludePartial] = useState(false);
  const [excludedCreditIds, setExcludedCreditIds] = useState<Record<string, boolean>>({});
  const [emailOverrides, setEmailOverrides] = useState<Record<string, string>>({});
  const [reminderSubject, setReminderSubject] = useState(REMINDER_DEFAULT_SUBJECT);
  const [reminderBody, setReminderBody] = useState(REMINDER_DEFAULT_BODY);
  const [reminderTab, setReminderTab] = useState<"edit" | "preview">("edit");

  // Form State: Recipient Selection
  const [useCustomRecipient, setUseCustomRecipient] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");

  // Form State: Reason / Preset
  const [creditType, setCreditType] = useState<CreditType>("welcome");
  const [creditAmount, setCreditAmount] = useState("50.00");
  const [creditReason, setCreditReason] = useState("Welcome to team");
  const [validThroughDate, setValidThroughDate] = useState("");

  // Form State: Email Customization
  const [emailSubject, setEmailSubject] = useState("$50 Swag Credit Code");
  const [emailBody, setEmailBody] = useState(WELCOME_TEMPLATE);
  const [isSubjectManuallyEdited, setIsSubjectManuallyEdited] = useState(false);
  const [isBodyManuallyEdited, setIsBodyManuallyEdited] = useState(false);
  const [emailTab, setEmailTab] = useState<"edit" | "preview">("edit");

  // Success State
  const [createdCredit, setCreatedCredit] = useState<SwagCredit | null>(null);
  const [issueResult, setIssueResult] = useState<{
    emailSent: boolean;
    emailError?: string;
    recipientEmail: string;
  } | null>(null);
  const [isSuccessOpen, setIsSuccessOpen] = useState(false);

  // Server functions
  const getCredits = useServerFn(getSwagCreditsFn);
  const issueCredit = useServerFn(issueSwagCreditFn);
  const revokeCredit = useServerFn(revokeSwagCreditFn);
  const syncBalances = useServerFn(syncSwagCreditBalancesFn);
  const checkConfig = useServerFn(checkShopifyConfigFn);
  const sendReminders = useServerFn(sendSwagCreditRemindersFn);

  // Queries
  const { data: config, isLoading: isConfigLoading } = useQuery({
    queryKey: ["shopify-config-check"],
    enabled: canAccess,
    queryFn: () => checkConfig(),
  });

  // Pull all agents and emails from Agent Toolbox (toolbox_agents table)
  const { data: toolboxAgents = [], isLoading: isAgentsLoading } = useQuery({
    queryKey: ["toolbox-agents-for-swag"],
    enabled: canAccess,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("toolbox_agents")
        .select("id, name, email, active")
        .order("name", { ascending: true });
      if (error) throw error;
      return (data ?? []) as ToolboxAgent[];
    },
  });

  const {
    data: credits = [],
    isLoading: isCreditsLoading,
    isRefetching,
  } = useQuery({
    queryKey: ["swag-credits-list"],
    enabled: canAccess,
    queryFn: () => getCredits() as Promise<SwagCredit[]>,
  });

  // Mutations
  const issueMutation = useMutation({
    mutationFn: async (payload: {
      agentName: string;
      recipientEmail: string;
      amount: number;
      reason: string;
      creditType: CreditType;
      emailSubject: string;
      emailBody: string;
    }) => {
      const res = await issueCredit({ data: payload });
      return res;
    },
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ["swag-credits-list"] });
      setCreatedCredit(res.credit as SwagCredit);
      setIssueResult({
        emailSent: !!res.emailSent,
        emailError: res.emailError,
        recipientEmail: res.recipientEmail,
      });
      setIsIssueOpen(false);
      setIsSuccessOpen(true);

      if (res.emailSent) {
        toast.success(`Swag credit issued and email sent to ${res.recipientEmail} via Resend!`);
      } else {
        toast.warning(
          `Swag credit issued in Shopify, but email could not be sent: ${res.emailError || "Unknown error"}. You can copy the code manually.`,
          { duration: 8000 },
        );
      }
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to issue swag credit.");
    },
  });

  const revokeMutation = useMutation({
    mutationFn: async (creditId: string) => {
      await revokeCredit({ data: { creditId } });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["swag-credits-list"] });
      toast.success("Swag credit successfully revoked.");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to revoke swag credit.");
    },
  });

  const syncMutation = useMutation({
    mutationFn: () => syncBalances(),
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ["swag-credits-list"] });
      toast.success(
        `Balances synchronized! ${res.syncCount} updated, ${res.revokedCount} revoked, ${res.errorCount} failed.`,
      );
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to sync balances.");
    },
  });

  const sendRemindersMutation = useMutation({
    mutationFn: async (payload: {
      recipients: Array<{ creditId: string; recipientEmail: string }>;
      includeUnspent: boolean;
      includePartial: boolean;
      emailSubject: string;
      emailBody: string;
    }) => {
      return await sendReminders({ data: payload });
    },
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ["swag-credits-list"] });
      if (res.sentCount > 0 && res.failedCount === 0) {
        toast.success(
          `Successfully sent ${res.sentCount} swag credit reminder email${res.sentCount === 1 ? "" : "s"}!`,
        );
        setIsReminderOpen(false);
      } else if (res.sentCount > 0 && res.failedCount > 0) {
        toast.warning(
          `Sent ${res.sentCount} email${res.sentCount === 1 ? "" : "s"}, ${res.failedCount} failed: ${res.errors?.[0] || ""}`,
          { duration: 8000 },
        );
        setIsReminderOpen(false);
      } else {
        toast.error(
          res.errors?.[0] || "No reminder emails could be sent. Please check recipient email addresses.",
        );
      }
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to send reminder emails.");
    },
  });

  // Resolve email for a credit record (uses stored recipient_email, or matches agent_name in toolbox_agents, or manual override)
  const resolveCreditEmail = useMemo(() => {
    const agentEmailByName = new Map<string, string>();
    for (const a of toolboxAgents) {
      if (a.name && a.email) {
        agentEmailByName.set(a.name.trim().toLowerCase(), a.email.trim());
      }
    }
    return (credit: SwagCredit): string => {
      if (emailOverrides[credit.id] !== undefined) {
        return emailOverrides[credit.id];
      }
      if (credit.recipient_email && credit.recipient_email.trim()) {
        return credit.recipient_email.trim();
      }
      const matched = agentEmailByName.get((credit.agent_name || "").trim().toLowerCase());
      if (matched) return matched;
      // If agent_name itself looks like an email
      if (credit.agent_name && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(credit.agent_name.trim())) {
        return credit.agent_name.trim();
      }
      return "";
    };
  }, [toolboxAgents, emailOverrides]);

  // Categorize credits by balance status (strictly excluding $0 balance and non-active credits)
  const reminderStats = useMemo(() => {
    const unspent: SwagCredit[] = [];
    const partial: SwagCredit[] = [];
    let zeroBalanceCount = 0;

    for (const c of credits) {
      const bal = Number(c.balance || 0);
      const amt = Number(c.amount || 0);
      if (c.status !== "active" || bal <= 0) {
        if (bal <= 0) zeroBalanceCount++;
        continue;
      }
      if (bal >= amt - 0.005) {
        unspent.push(c);
      } else {
        partial.push(c);
      }
    }

    return { unspent, partial, zeroBalanceCount, totalEligible: unspent.length + partial.length };
  }, [credits]);

  // Credits matching the checked category boxes (never includes $0 balance)
  const matchingReminderCredits = useMemo(() => {
    const list: SwagCredit[] = [];
    if (includeUnspent) {
      list.push(...reminderStats.unspent);
    }
    if (includePartial) {
      list.push(...reminderStats.partial);
    }
    return list;
  }, [includeUnspent, includePartial, reminderStats]);

  // Selected credits ready to send (checked individually and has valid email)
  const selectedReminderRecipients = useMemo(() => {
    return matchingReminderCredits
      .filter((c) => !excludedCreditIds[c.id])
      .map((c) => ({
        credit: c,
        email: resolveCreditEmail(c).trim(),
      }));
  }, [matchingReminderCredits, excludedCreditIds, resolveCreditEmail]);

  const validSelectedRecipients = useMemo(() => {
    return selectedReminderRecipients.filter((r) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email));
  }, [selectedReminderRecipients]);

  const handleOpenReminderDialog = () => {
    setIncludeUnspent(true);
    setIncludePartial(reminderStats.unspent.length === 0 && reminderStats.partial.length > 0);
    setExcludedCreditIds({});
    setReminderSubject(REMINDER_DEFAULT_SUBJECT);
    setReminderBody(REMINDER_DEFAULT_BODY);
    setReminderTab("edit");
    setIsReminderOpen(true);
  };

  const handleSendRemindersSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!includeUnspent && !includePartial) {
      toast.error("Please check at least one recipient group above.");
      return;
    }
    if (validSelectedRecipients.length === 0) {
      toast.error("No selected recipients with valid email addresses.");
      return;
    }
    if (!reminderSubject.trim() || !reminderBody.trim()) {
      toast.error("Please provide both an email subject and body.");
      return;
    }
    sendRemindersMutation.mutate({
      recipients: validSelectedRecipients.map((r) => ({
        creditId: r.credit.id,
        recipientEmail: r.email,
      })),
      includeUnspent,
      includePartial,
      emailSubject: reminderSubject.trim(),
      emailBody: reminderBody.trim(),
    });
  };

  // Preset switching logic
  const handleCreditTypeChange = (newType: CreditType) => {
    setCreditType(newType);
    setIsSubjectManuallyEdited(false);
    setIsBodyManuallyEdited(false);

    if (newType === "welcome") {
      setCreditAmount("50.00");
      setCreditReason("Welcome to team");
      setEmailSubject("$50 Swag Credit Code");
      setEmailBody(WELCOME_TEMPLATE);
    } else if (newType === "agent_level") {
      setCreditAmount("100.00");
      setCreditReason("Agent level");
      setEmailSubject("$100 Gift Code - MSREG Swag Credit");
      setEmailBody(AGENT_LEVEL_TEMPLATE(validThroughDate, "100"));
    } else {
      // other
      if (creditReason === "Welcome to team" || creditReason === "Agent level") {
        setCreditReason("");
      }
      setEmailSubject("Your MSREG Swag Store Gift Code");
      setEmailBody(OTHER_TEMPLATE);
    }
  };

  // Dynamic Amount adjustments
  const handleAmountChange = (newAmount: string) => {
    setCreditAmount(newAmount);
    if (!isSubjectManuallyEdited) {
      if (creditType === "welcome") {
        setEmailSubject(`$${newAmount || "0"} Swag Credit Code`);
      } else if (creditType === "agent_level") {
        setEmailSubject(`$${newAmount || "0"} Gift Code - MSREG Swag Credit`);
      }
    }
    if (!isBodyManuallyEdited && creditType === "agent_level") {
      setEmailBody(AGENT_LEVEL_TEMPLATE(validThroughDate, newAmount));
    }
  };

  // Valid through date adjustments for Agent Level
  const handleValidThroughChange = (newDate: string) => {
    setValidThroughDate(newDate);
    if (!isBodyManuallyEdited && creditType === "agent_level") {
      setEmailBody(AGENT_LEVEL_TEMPLATE(newDate, creditAmount));
    }
  };

  // Reset email copy back to template default
  const handleResetTemplate = () => {
    setIsSubjectManuallyEdited(false);
    setIsBodyManuallyEdited(false);
    if (creditType === "welcome") {
      setEmailSubject(`$${creditAmount || "50"} Swag Credit Code`);
      setEmailBody(WELCOME_TEMPLATE);
    } else if (creditType === "agent_level") {
      setEmailSubject(`$${creditAmount || "100"} Gift Code - MSREG Swag Credit`);
      setEmailBody(AGENT_LEVEL_TEMPLATE(validThroughDate, creditAmount));
    } else {
      setEmailSubject("Your MSREG Swag Store Gift Code");
      setEmailBody(OTHER_TEMPLATE);
    }
    toast.info("Reset subject and body to default template.");
  };

  // Agent dropdown selection
  const handleAgentSelect = (agentId: string) => {
    setSelectedAgentId(agentId);
    const agent = toolboxAgents.find((a) => a.id === agentId);
    if (agent) {
      setRecipientName(agent.name);
      setRecipientEmail(agent.email || "");
    }
  };

  // Open Issue Dialog with clean initial state
  const handleOpenIssue = () => {
    setUseCustomRecipient(false);
    setSelectedAgentId("");
    setRecipientName("");
    setRecipientEmail("");
    setCreditType("welcome");
    setCreditAmount("50.00");
    setCreditReason("Welcome to team");
    setValidThroughDate("");
    setEmailSubject("$50 Swag Credit Code");
    setEmailBody(WELCOME_TEMPLATE);
    setIsSubjectManuallyEdited(false);
    setIsBodyManuallyEdited(false);
    setEmailTab("edit");
    setIsIssueOpen(true);
  };

  // Submission handler
  const handleIssueSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const finalName = recipientName.trim();
    const finalEmail = recipientEmail.trim();

    if (!finalName) {
      toast.error("Please select an agent or enter a recipient name.");
      return;
    }
    if (!finalEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(finalEmail)) {
      toast.error("Please provide a valid recipient email address.");
      return;
    }

    const amountNum = parseFloat(creditAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      toast.error("Please enter a valid positive credit amount.");
      return;
    }

    const finalReason = creditReason.trim();
    if (!finalReason) {
      toast.error("Please enter a reason or milestone.");
      return;
    }

    if (!emailSubject.trim()) {
      toast.error("Please enter an email subject line.");
      return;
    }

    if (!emailBody.trim()) {
      toast.error("Please enter the email body.");
      return;
    }

    issueMutation.mutate({
      agentName: finalName,
      recipientEmail: finalEmail,
      amount: amountNum,
      reason: finalReason,
      creditType,
      emailSubject: emailSubject.trim(),
      emailBody: emailBody.trim(),
    });
  };

  // Filters logic
  const filteredCredits = useMemo(() => {
    return credits.filter((c) => {
      const matchesStatus = statusFilter === "all" || c.status === statusFilter;
      const searchLower = searchTerm.toLowerCase();
      const matchesSearch =
        !searchTerm ||
        c.agent_name?.toLowerCase().includes(searchLower) ||
        (c.recipient_email && c.recipient_email.toLowerCase().includes(searchLower)) ||
        c.reason?.toLowerCase().includes(searchLower) ||
        c.gift_card_code?.toLowerCase().includes(searchLower);
      return matchesStatus && matchesSearch;
    });
  }, [credits, searchTerm, statusFilter]);

  const stats = useMemo(() => {
    const totalAmount = credits.reduce((acc, c) => acc + (c.amount || 0), 0);
    const totalBalance = credits.reduce((acc, c) => acc + (c.balance || 0), 0);
    const activeCount = credits.filter((c) => c.status === "active").length;
    const revokedCount = credits.filter((c) => c.status === "revoked").length;
    return { totalAmount, totalBalance, activeCount, revokedCount, count: credits.length };
  }, [credits]);

  const toggleRevealCode = (id: string) => {
    setRevealedCodes((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCodeId(id);
    toast.success("Code copied to clipboard!");
    setTimeout(() => setCopiedCodeId(null), 2000);
  };

  if (authLoading || isConfigLoading) {
    return <div className="p-8 text-center text-text-secondary">Loading swag credits system...</div>;
  }

  if (!canAccess) {
    return <Navigate to="/dashboard" />;
  }

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6">
      {/* Page Header */}
      <PageHeader
        title="Swag credits"
        subtitle={`${stats.activeCount} active ${stats.activeCount === 1 ? "credit" : "credits"} with $${stats.totalBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })} left to spend at msregswag.com.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => syncMutation.mutate()}
              disabled={syncMutation.isPending || isRefetching || !config?.configured}
              className="border-border text-text-primary hover:bg-surface-2 h-9 text-xs"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 mr-1.5 ${syncMutation.isPending || isRefetching ? "animate-spin" : ""}`}
              />
              Sync balances
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleOpenReminderDialog}
              disabled={isCreditsLoading}
              className="h-9 text-xs"
            >
              <Send className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
              Send reminders
              {reminderStats.totalEligible > 0 && (
                <span className="ml-1.5 px-1.5 py-0.2 rounded-md bg-accent-subtle text-accent tabular-nums text-xs">
                  {reminderStats.totalEligible}
                </span>
              )}
            </Button>
            <Button
              onClick={handleOpenIssue}
              disabled={!config?.configured}
              size="sm"
              className="bg-primary text-primary-foreground hover:bg-primary-hover font-semibold h-9 text-xs"
            >
              <Plus className="h-3.5 w-3.5 mr-1" /> Give a credit
            </Button>
          </div>
        }
      />

      {/* Configuration Status Notice (informative, not alarming) */}
      {!isConfigLoading && !config?.configured && (
        <Card className="p-4 border-border bg-surface-2 rounded-lg flex items-start gap-3">
          <div className="p-2 rounded-lg bg-warning-subtle text-warning shrink-0 mt-0.5">
            <Ticket className="h-4 w-4" />
          </div>
          <div className="space-y-1 text-xs">
            <div className="font-semibold text-text-primary">
              Credits can't be issued from here yet
            </div>
            <p className="text-text-secondary leading-relaxed">
              The Shopify connection isn't set up on this site. You can still see every credit already issued. (Missing setting: <code className="text-xs">SHOPIFY_STORE_URL</code>)
            </p>
          </div>
        </Card>
      )}

      {/* Resend Configuration Notice */}
      {!isConfigLoading && !config?.hasResend && (
        <Card className="p-3.5 border-border bg-surface-2 rounded-lg flex items-center gap-3">
          <Mail className="h-4 w-4 text-warning shrink-0" />
          <div className="text-xs text-text-secondary">
            Emails are off, so copy the gift card code and send it yourself. (Missing setting: <code className="text-xs">RESEND_API_KEY</code>)
          </div>
        </Card>
      )}

      {/* Main Content Dashboard */}
      <Card className="border-border bg-surface-1 rounded-lg overflow-hidden">
        <CardHeader className="p-5 border-b border-border">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <CardTitle className="text-base font-semibold">Credits given</CardTitle>
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Search Bar */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-muted" />
                <Input
                  placeholder="Agent, email or reason"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 w-60 h-9 text-xs"
                />
              </div>

              {/* Status Filter */}
              <Select value={statusFilter} onValueChange={(v: any) => setStatusFilter(v)}>
                <SelectTrigger className="w-36 h-9 text-xs">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent className="bg-surface-1 border-border text-text-primary">
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="revoked">Revoked</SelectItem>
                  <SelectItem value="expired">Expired</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader className="bg-surface-2 border-b border-border">
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-text-secondary font-medium text-xs">Agent / recipient</TableHead>
                <TableHead className="text-text-secondary font-medium text-xs">Milestone / reason</TableHead>
                <TableHead className="text-text-secondary font-medium text-xs text-right">Original</TableHead>
                <TableHead className="text-text-secondary font-medium text-xs text-right">Balance</TableHead>
                <TableHead className="text-text-secondary font-medium text-xs">Gift card code</TableHead>
                <TableHead className="text-text-secondary font-medium text-xs">Status</TableHead>
                <TableHead className="text-text-secondary font-medium text-xs">Issued date</TableHead>
                <TableHead className="text-text-secondary font-medium text-xs text-right w-24">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isCreditsLoading && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-text-secondary py-12">
                    <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-accent" />
                    Loading swag credits records...
                  </TableCell>
                </TableRow>
              )}

              {!isCreditsLoading && filteredCredits.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-text-muted py-12 text-xs">
                    No matching swag store credits found.
                  </TableCell>
                </TableRow>
              )}

              {!isCreditsLoading &&
                filteredCredits.map((credit) => {
                  const isRevealed = !!revealedCodes[credit.id];
                  const isCopied = copiedCodeId === credit.id;
                  const displayCode = isRevealed
                    ? credit.gift_card_code
                    : `•••• •••• •••• ${(credit.gift_card_code ?? "").slice(-4)}`;

                  return (
                    <TableRow
                      key={credit.id}
                      className="border-b border-border hover:bg-surface-2 transition-colors"
                    >
                      <TableCell>
                        <div className="font-semibold text-text-primary text-sm">{credit.agent_name}</div>
                        {credit.recipient_email && (
                          <div className="text-xs text-text-secondary flex items-center gap-1 mt-0.5">
                            <Mail className="h-3 w-3 text-text-muted" />
                            {credit.recipient_email}
                          </div>
                        )}
                      </TableCell>
                      <TableCell
                        className="max-w-xs truncate text-text-secondary text-xs"
                        title={credit.reason}
                      >
                        {credit.reason}
                      </TableCell>
                      <TableCell className="text-right text-text-muted tabular-nums text-xs">
                        ${credit.amount.toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right font-semibold text-text-primary tabular-nums text-xs">
                        ${credit.balance.toFixed(2)}
                      </TableCell>
                      <TableCell>
                        <div className="inline-flex items-center gap-1.5 bg-surface-2 px-2.5 py-1 rounded-lg">
                          <code className="font-mono text-xs text-accent font-semibold select-all">
                            {displayCode}
                          </code>
                          <button
                            onClick={() => toggleRevealCode(credit.id)}
                            className="p-1 hover:text-text-primary text-text-muted transition-colors"
                            title={isRevealed ? "Hide code" : "Reveal code"}
                          >
                            {isRevealed ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            onClick={() => copyToClipboard(credit.gift_card_code, credit.id)}
                            className="p-1 hover:text-text-primary text-text-muted transition-colors"
                            title="Copy code"
                          >
                            {isCopied ? (
                              <Check className="h-3.5 w-3.5 text-success" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            credit.status === "active"
                              ? "bg-success-subtle text-success border-success-line text-xs font-semibold"
                              : credit.status === "revoked"
                                ? "bg-danger-subtle text-danger border-danger-line text-xs font-semibold"
                                : "bg-warning-subtle text-warning border-warning-line text-xs font-semibold"
                          }
                        >
                          {credit.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-text-muted">
                        <div className="flex items-center gap-1">
                          <Calendar className="h-3 w-3 text-text-muted" />
                          {format(new Date(credit.created_at), "MMM d, yyyy")}
                        </div>
                        {credit.creator?.email && (
                          <div className="text-xs text-text-muted mt-0.5">
                            by {credit.creator.email.split("@")[0]}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {credit.status === "active" ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              if (
                                await confirmAction(
                                  `Are you sure you want to revoke this credit for $${credit.balance.toFixed(
                                    2,
                                  )}? This will permanently disable the gift card in Shopify.`,
                                )
                              ) {
                                revokeMutation.mutate(credit.id);
                              }
                            }}
                            className="text-danger hover:text-danger hover:bg-danger-subtle h-7 px-2 text-xs"
                            disabled={revokeMutation.isPending}
                          >
                            <Ban className="h-3 w-3 mr-1" />
                            Revoke
                          </Button>
                        ) : (
                          <span className="text-xs text-text-muted pr-2">
                            Revoked
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* ISSUE CREDIT DIALOG */}
      <Dialog open={isIssueOpen} onOpenChange={setIsIssueOpen}>
        <DialogContent className="bg-surface-1 border-border text-text-primary max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-text-primary text-xl font-semibold flex items-center gap-2">
              <Ticket className="h-5 w-5 text-muted-foreground" />
              Issue swag store credit
            </DialogTitle>
            <DialogDescription className="text-xs text-text-secondary">
              Generate a Shopify gift card code and dispatch the formatted notification email via Resend.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleIssueSubmit} className="space-y-5 py-2">
            {/* Step 1: Agent Recipient Selection */}
            <div className="space-y-3 p-4 rounded-lg bg-surface-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-accent flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" /> Select agent
                </Label>
                <div className="flex items-center gap-2">
                  <Label htmlFor="manual-agent-toggle" className="text-xs text-text-secondary cursor-pointer">
                    Manual entry
                  </Label>
                  <Switch
                    id="manual-agent-toggle"
                    checked={useCustomRecipient}
                    onCheckedChange={(checked) => {
                      setUseCustomRecipient(checked);
                      if (checked) {
                        setSelectedAgentId("");
                      }
                    }}
                  />
                </div>
              </div>

              {!useCustomRecipient ? (
                <div className="space-y-2.5">
                  <div>
                    <Label htmlFor="agent-dropdown" className="text-xs text-text-secondary mb-1 block">
                      Agent from toolbox roster ({toolboxAgents.length} agents)
                    </Label>
                    <Select value={selectedAgentId} onValueChange={handleAgentSelect}>
                      <SelectTrigger
                        id="agent-dropdown"
                       
                      >
                        <SelectValue
                          placeholder={
                            isAgentsLoading ? "Loading agents from Toolbox..." : "Choose an agent from Toolbox…"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent className="bg-surface-1 border-border text-text-primary max-h-60 overflow-y-auto">
                        {toolboxAgents.map((agent) => (
                          <SelectItem
                            key={agent.id}
                            value={agent.id}
                            className="text-text-primary focus:bg-surface-2 cursor-pointer"
                          >
                            <span className="font-medium">{agent.name}</span>
                            {agent.email ? (
                              <span className="text-text-muted text-xs ml-2">({agent.email})</span>
                            ) : (
                              <span className="text-warning text-xs ml-2">(No email in toolbox)</span>
                            )}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Editable Recipient Email & Name display */}
                  {selectedAgentId && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="space-y-1">
                        <Label htmlFor="agent-name-confirm" className="text-xs text-text-secondary">
                          Agent name
                        </Label>
                        <Input
                          id="agent-name-confirm"
                          value={recipientName}
                          onChange={(e) => setRecipientName(e.target.value)}
                          className="text-sm"
                          placeholder="Agent name"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="agent-email-confirm" className="text-xs text-text-secondary flex items-center justify-between">
                          <span>Recipient email</span>
                          {!recipientEmail && (
                            <span className="text-xs text-warning font-medium">Required</span>
                          )}
                        </Label>
                        <Input
                          id="agent-email-confirm"
                          type="email"
                          value={recipientEmail}
                          onChange={(e) => setRecipientEmail(e.target.value)}
                          placeholder="agent@example.com"
                          className={`bg-surface-1 border-border focus-visible:ring-1 focus-visible:ring-accent text-sm text-text-primary ${
                            !recipientEmail ? "border-warning-line" : ""
                          }`}
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Manual Entry Mode */
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="custom-name" className="text-xs text-text-secondary flex items-center gap-1">
                      <User className="h-3 w-3" /> Agent / recipient name
                    </Label>
                    <Input
                      id="custom-name"
                      placeholder="e.g. John Doe"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      className="text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="custom-email" className="text-xs text-text-secondary flex items-center gap-1">
                      <Mail className="h-3 w-3" /> Recipient email
                    </Label>
                    <Input
                      id="custom-email"
                      type="email"
                      placeholder="e.g. john@mattsmithrealestategroup.com"
                      value={recipientEmail}
                      onChange={(e) => setRecipientEmail(e.target.value)}
                      className="text-sm"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: What is this credit for? */}
            <div className="space-y-3 p-4 rounded-lg bg-surface-2">
              <Label className="text-xs font-semibold text-accent flex items-center gap-1.5">
                <Award className="h-3.5 w-3.5" /> 2. What is it for?
              </Label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* Option 1: Welcome to team */}
                <button
                  type="button"
                  onClick={() => handleCreditTypeChange("welcome")}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    creditType === "welcome"
                      ? "bg-accent-subtle border-accent text-text-primary ring-1 ring-accent"
                      : "bg-surface-1 border-border hover:border-text-muted text-text-secondary"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Sparkles className={`h-4 w-4 ${creditType === "welcome" ? "text-muted-foreground" : "text-text-muted"}`} />
                    <span className="font-semibold text-sm text-text-primary">1. Welcome to team</span>
                  </div>
                  <div className="text-xs text-text-muted leading-relaxed">
                    $50 default credit for newly onboarded team agents.
                  </div>
                </button>

                {/* Option 2: Agent level */}
                <button
                  type="button"
                  onClick={() => handleCreditTypeChange("agent_level")}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    creditType === "agent_level"
                      ? "bg-accent-subtle border-accent text-text-primary ring-1 ring-accent"
                      : "bg-surface-1 border-border hover:border-text-muted text-text-secondary"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Award className={`h-4 w-4 ${creditType === "agent_level" ? "text-muted-foreground" : "text-text-muted"}`} />
                    <span className="font-semibold text-sm text-text-primary">2. Agent level</span>
                  </div>
                  <div className="text-xs text-text-muted leading-relaxed">
                    $100 default credit for Level 2+ milestone qualifications.
                  </div>
                </button>

                {/* Option 3: Other */}
                <button
                  type="button"
                  onClick={() => handleCreditTypeChange("other")}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    creditType === "other"
                      ? "bg-accent-subtle border-accent text-text-primary ring-1 ring-accent"
                      : "bg-surface-1 border-border hover:border-text-muted text-text-secondary"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Ticket className={`h-4 w-4 ${creditType === "other" ? "text-muted-foreground" : "text-text-muted"}`} />
                    <span className="font-semibold text-sm text-text-primary">3. Other</span>
                  </div>
                  <div className="text-xs text-text-muted leading-relaxed">
                    Custom amount, reason, and custom email message.
                  </div>
                </button>
              </div>

              {/* Amount & Reason / Milestone inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="space-y-1.5">
                  <Label htmlFor="credit-amount" className="text-xs text-text-secondary font-medium">
                    Credit amount ($)
                  </Label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-text-muted text-sm">$</span>
                    <Input
                      id="credit-amount"
                      type="number"
                      placeholder="50.00"
                      step="0.01"
                      min="1"
                      max="1000"
                      value={creditAmount}
                      onChange={(e) => handleAmountChange(e.target.value)}
                      className="pl-7 text-sm tabular-nums"
                    />
                  </div>
                </div>

                {creditType === "agent_level" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="valid-through-input" className="text-xs text-text-secondary font-medium">
                      Credit valid through (date)
                    </Label>
                    <Input
                      id="valid-through-input"
                      placeholder="e.g. Dec 31, 2026 or Q3 2026"
                      value={validThroughDate}
                      onChange={(e) => handleValidThroughChange(e.target.value)}
                      className="text-sm"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="credit-reason" className="text-xs text-text-secondary font-medium">
                      Sales milestone / reason note
                    </Label>
                    <Input
                      id="credit-reason"
                      placeholder="e.g. Welcome to team, Top Producer award…"
                      value={creditReason}
                      onChange={(e) => setCreditReason(e.target.value)}
                      className="text-sm"
                    />
                  </div>
                )}
              </div>

              {creditType === "agent_level" && (
                <div className="space-y-1.5 pt-1">
                  <Label htmlFor="agent-level-reason" className="text-xs text-text-secondary font-medium">
                    Milestone record note
                  </Label>
                  <Input
                    id="agent-level-reason"
                    value={creditReason}
                    onChange={(e) => setCreditReason(e.target.value)}
                    placeholder="e.g. Agent level 2 qualification"
                    className="text-sm"
                  />
                </div>
              )}
            </div>

            {/* Step 3: Email Body & Subject Line */}
            <div className="space-y-3 p-4 rounded-lg bg-surface-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-accent flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" /> Email notification (Resend)
                </Label>
                <div className="flex items-center gap-2">
                  {(isSubjectManuallyEdited || isBodyManuallyEdited) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleResetTemplate}
                      className="h-7 text-xs text-text-muted hover:text-text-primary px-2"
                    >
                      <RotateCcw className="h-3 w-3 mr-1" /> Reset preset
                    </Button>
                  )}
                  <Tabs value={emailTab} onValueChange={(v) => setEmailTab(v as any)} className="w-auto">
                    <TabsList className="bg-surface-1 h-7 p-0.5 border border-border">
                      <TabsTrigger value="edit" className="text-xs h-6 px-2.5">
                        Edit
                      </TabsTrigger>
                      <TabsTrigger value="preview" className="text-xs h-6 px-2.5">
                        Preview
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="email-subject" className="text-xs text-text-secondary font-medium">
                  Subject line
                </Label>
                <Input
                  id="email-subject"
                  value={emailSubject}
                  onChange={(e) => {
                    setEmailSubject(e.target.value);
                    setIsSubjectManuallyEdited(true);
                  }}
                  className="text-sm"
                  placeholder="Email subject line…"
                />
              </div>

              {emailTab === "edit" ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="email-body" className="text-xs text-text-secondary font-medium">
                      Email body
                    </Label>
                    <span className="text-xs text-text-muted">
                      Use <code className="text-accent font-mono bg-surface-1 px-1 py-0.5 rounded border border-border">{"{{code}}"}</code> as code placeholder
                    </span>
                  </div>
                  <Textarea
                    id="email-body"
                    rows={6}
                    value={emailBody}
                    onChange={(e) => {
                      setEmailBody(e.target.value);
                      setIsBodyManuallyEdited(true);
                    }}
                    className="text-sm font-sans leading-relaxed min-h-[140px]"
                    placeholder="Write the email body text…"
                  />
                </div>
              ) : (
                /* Live Preview Container */
                <div className="rounded-lg border border-border bg-[#0C0F17] p-5 text-foreground text-sm space-y-3 font-sans">
                  <div className="pb-2.5 flex items-center justify-between text-xs text-muted-foreground">
                    <div>
                      <span className="text-muted-foreground font-medium">To:</span> {recipientEmail || "agent@example.com"}
                    </div>
                    <div>
                      <span className="text-muted-foreground font-medium">From:</span> MSREG swag store
                    </div>
                  </div>
                  <div className="font-semibold text-foreground text-base">{emailSubject}</div>
                  <div className="whitespace-pre-wrap text-foreground leading-relaxed py-1 text-sm">
                    {emailBody.replace(
                      /\{\{\s*code\s*\}\}|\[\s*code\s*\]/gi,
                      "[GIFT-CARD-CODE]",
                    )}
                  </div>
                  <div className="bg-[#131826] border border-warning-line rounded-lg p-4 text-center my-2">
                    <div className="text-xs font-semibold text-warning">
                      MSREG gift card voucher
                    </div>
                    <div className="tabular-nums text-xl font-semibold text-foreground my-1">
                      •••• •••• •••• {creditAmount ? `$${creditAmount}` : "$50.00"}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Store:{" "}
                      <a href="http://www.msregswag.com" target="_blank" rel="noreferrer" className="text-warning underline inline-flex items-center gap-0.5 font-medium">
                        www.msregswag.com <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsIssueOpen(false)}
                className="border-border text-text-secondary hover:bg-surface-2 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-primary text-primary-foreground hover:bg-primary-hover font-semibold text-xs"
                disabled={issueMutation.isPending}
              >
                {issueMutation.isPending ? "Generating & sending…" : "Issue & Send via Resend"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* SUCCESS DIALOG displaying the newly generated code & Resend delivery feedback */}
      <Dialog open={isSuccessOpen} onOpenChange={setIsSuccessOpen}>
        <DialogContent className="bg-surface-1 border-border text-text-primary max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-text-primary text-xl font-semibold flex items-center gap-2">
              <Ticket className="h-6 w-6 text-success" />
              Gift card code generated
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-3 text-center">
            {/* Resend Status Banner */}
            {issueResult?.emailSent ? (
              <div className="flex items-center gap-2.5 p-3 rounded-lg bg-success-subtle text-success text-sm text-left">
                <Check className="h-5 w-5 shrink-0 text-success" />
                <div>
                  <div className="font-semibold text-foreground">Email sent</div>
                  <div className="text-xs text-success">
                    The gift card code was emailed to <span className="font-medium text-foreground">{issueResult.recipientEmail}</span>.
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-warning-subtle text-warning text-sm text-left">
                <AlertTriangle className="h-5 w-5 shrink-0 text-warning mt-0.5" />
                <div>
                  <div className="font-semibold text-foreground">Gift card created (email not sent)</div>
                  <div className="text-xs text-warning">
                    {issueResult?.emailError || "Email could not be delivered."} You can copy the code below and send it to {issueResult?.recipientEmail} manually.
                  </div>
                </div>
              </div>
            )}

            <p className="text-text-secondary text-sm">
              Issued for <strong className="text-text-primary">{createdCredit?.agent_name}</strong>
            </p>

            <div className="bg-surface-2 p-5 rounded-lg flex flex-col items-center gap-3">
              <span className="text-xs text-text-muted font-semibold">
                Shopify gift card code
              </span>
              <code className="text-accent font-mono text-2xl font-semibold select-all bg-surface-1 px-5 py-2.5 rounded-md border border-border">
                {createdCredit?.gift_card_code}
              </code>
              <Button
                size="sm"
                onClick={() =>
                  copyToClipboard(
                    createdCredit?.gift_card_code || "",
                    createdCredit?.id || "success-dialog",
                  )
                }
                className="bg-primary text-primary-foreground hover:bg-primary-hover text-xs font-semibold"
              >
                {copiedCodeId === createdCredit?.id || copiedCodeId === "success-dialog" ? (
                  <>
                    <Check className="h-4 w-4 mr-1.5 text-success" />
                    Copied to clipboard
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 mr-1.5" />
                    Copy code
                  </>
                )}
              </Button>
            </div>

            <div className="text-left space-y-1.5 text-xs text-text-secondary bg-surface-2 p-3.5 rounded-lg">
              <div className="font-semibold text-text-primary mb-1">Details:</div>
              <div>• <strong>Recipient</strong>: {createdCredit?.agent_name} {issueResult?.recipientEmail && `(${issueResult.recipientEmail})`}</div>
              <div>• <strong>Amount</strong>: ${createdCredit?.amount.toFixed(2)}</div>
              <div>• <strong>Reason</strong>: {createdCredit?.reason}</div>
              <div className="text-warning mt-2 text-xs">
                ⚠️ Shopify masks gift card codes to their last 4 characters on subsequent loads. It will remain securely recorded in this Hub.
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              size="sm"
              onClick={() => setIsSuccessOpen(false)}
              className="bg-surface-2 hover:bg-surface-3 text-text-primary w-full border border-border text-xs"
            >
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SEND BALANCE REMINDER EMAILS DIALOG */}
      <Dialog open={isReminderOpen} onOpenChange={setIsReminderOpen}>
        <DialogContent className="bg-surface-1 border-border text-text-primary max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-text-primary text-xl font-semibold flex items-center gap-2">
              <Send className="h-5 w-5 text-muted-foreground" />
              Email swag credit balance reminders
            </DialogTitle>
            <DialogDescription className="text-xs text-text-secondary">
              Send an email to agents with their available swag credit balance, gift card code, and a direct link to the swag store (www.msregswag.com).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSendRemindersSubmit} className="space-y-5 py-2">
            {/* Step 1: Audience Checkboxes */}
            <div className="space-y-3 p-4 rounded-lg bg-surface-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-accent flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" /> Choose who to email
                </Label>
                {config?.configured && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => syncMutation.mutate()}
                    disabled={syncMutation.isPending}
                    className="h-6 px-2 text-xs text-text-secondary hover:text-text-primary"
                  >
                    <RefreshCw
                      className={`h-3 w-3 mr-1 ${syncMutation.isPending ? "animate-spin" : ""}`}
                    />
                    Sync Shopify balances first
                  </Button>
                )}
              </div>

              <div className="space-y-2.5">
                {/* Checkbox 1: Unspent full balance */}
                <label
                  htmlFor="check-unspent"
                  className={`flex items-start justify-between gap-3 p-3 rounded-lg border transition-colors cursor-pointer ${
                    includeUnspent
                      ? "bg-accent-subtle border-border"
                      : "bg-surface-1 border-border hover:border-text-muted"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <Checkbox
                      id="check-unspent"
                      checked={includeUnspent}
                      onCheckedChange={(checked) => setIncludeUnspent(checked === true)}
                      className="mt-0.5"
                    />
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-text-primary">
                        Agents who haven&apos;t spent any of their money
                      </div>
                      <div className="text-xs text-text-secondary">
                        100% of their original swag credit is still available (Balance = Original Amount)
                      </div>
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className="bg-success-subtle text-success border-success-line text-xs tabular-nums shrink-0"
                  >
                    {reminderStats.unspent.length} {reminderStats.unspent.length === 1 ? "agent" : "agents"}
                  </Badge>
                </label>

                {/* Checkbox 2: Partially spent balance */}
                <label
                  htmlFor="check-partial"
                  className={`flex items-start justify-between gap-3 p-3 rounded-lg border transition-colors cursor-pointer ${
                    includePartial
                      ? "bg-accent-subtle border-border"
                      : "bg-surface-1 border-border hover:border-text-muted"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <Checkbox
                      id="check-partial"
                      checked={includePartial}
                      onCheckedChange={(checked) => setIncludePartial(checked === true)}
                      className="mt-0.5"
                    />
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-text-primary">
                        Include agents who have some of their amount left
                      </div>
                      <div className="text-xs text-text-secondary">
                        Have spent part of their credit, but still have a remaining balance over $0.00
                      </div>
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className="bg-warning-subtle text-warning border-warning-line text-xs tabular-nums shrink-0"
                  >
                    {reminderStats.partial.length} {reminderStats.partial.length === 1 ? "agent" : "agents"}
                  </Badge>
                </label>
              </div>

              <div className="flex items-center gap-2 text-xs text-text-muted pt-1">
                <Ban className="h-3.5 w-3.5 text-danger shrink-0" />
                <span>
                  Agents with a <strong className="text-text-secondary">$0.00 balance</strong> ({reminderStats.zeroBalanceCount} cards) or revoked credits are automatically excluded.
                </span>
              </div>
            </div>

            {/* Step 2: Matching Recipients Preview & Selection */}
            <div className="space-y-2.5 p-4 rounded-lg bg-surface-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-accent flex items-center gap-1.5">
                  <Ticket className="h-3.5 w-3.5" /> 2. Recipients ({validSelectedRecipients.length} of {matchingReminderCredits.length} ready)
                </Label>
                {matchingReminderCredits.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExcludedCreditIds({})}
                      className="text-xs text-accent hover:underline"
                    >
                      Select all
                    </button>
                    <span className="text-text-muted text-xs">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next: Record<string, boolean> = {};
                        for (const c of matchingReminderCredits) next[c.id] = true;
                        setExcludedCreditIds(next);
                      }}
                      className="text-xs text-text-muted hover:text-text-primary hover:underline"
                    >
                      Deselect all
                    </button>
                  </div>
                )}
              </div>

              {matchingReminderCredits.length === 0 ? (
                <div className="p-6 text-center text-xs text-text-muted bg-surface-1 rounded-lg border border-border">
                  {!includeUnspent && !includePartial
                    ? "Check at least one option above to see matching agents."
                    : "No active swag credits match the selected balance filter."}
                </div>
              ) : (
                <div className="max-h-52 overflow-y-auto divide-y divide-border rounded-lg border border-border bg-surface-1">
                  {matchingReminderCredits.map((credit) => {
                    const isSelected = !excludedCreditIds[credit.id];
                    const resolvedEmail = resolveCreditEmail(credit);
                    const hasValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resolvedEmail.trim());
                    const isUnspentCard = Number(credit.balance) >= Number(credit.amount) - 0.005;

                    return (
                      <div
                        key={credit.id}
                        className={`p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs transition-colors ${
                          isSelected ? "bg-surface-1" : "bg-surface-2 opacity-60"
                        }`}
                      >
                        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={(checked) => {
                              setExcludedCreditIds((prev) => ({
                                ...prev,
                                [credit.id]: checked !== true,
                              }));
                            }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-text-primary truncate">
                                {credit.agent_name}
                              </span>
                              <Badge
                                variant="outline"
                                className={
                                  isUnspentCard
                                    ? "bg-success-subtle text-success border-success-line text-xs py-0 h-4"
                                    : "bg-warning-subtle text-warning border-warning-line text-xs py-0 h-4"
                                }
                              >
                                {isUnspentCard ? "Unspent" : "Partial left"}
                              </Badge>
                              <span className="tabular-nums text-xs text-text-muted">
                                Code: ••••{(credit.gift_card_code ?? "").slice(-4)}
                              </span>
                            </div>

                            {credit.recipient_email ||
                            (resolvedEmail && emailOverrides[credit.id] === undefined) ? (
                              <div className="text-xs text-text-secondary truncate mt-0.5">
                                {resolvedEmail}
                              </div>
                            ) : (
                              <div className="mt-1 flex items-center gap-1.5">
                                <Input
                                  type="email"
                                  placeholder="Enter recipient email…"
                                  value={emailOverrides[credit.id] ?? resolvedEmail}
                                  onChange={(e) =>
                                    setEmailOverrides((prev) => ({
                                      ...prev,
                                      [credit.id]: e.target.value,
                                    }))
                                  }
                                  className={`h-6 text-xs px-2 w-56 bg-surface-2 ${
                                    !hasValidEmail ? "border-warning-line" : "border-border"
                                  }`}
                                />
                                {!hasValidEmail && (
                                  <span className="text-xs text-warning font-medium">
                                    Email required
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="text-right tabular-nums shrink-0 pl-6 sm:pl-0">
                          <span className="font-semibold text-success">
                            ${Number(credit.balance).toFixed(2)}
                          </span>
                          <span className="text-text-muted text-xs">
                            {" "}
                            / ${Number(credit.amount).toFixed(2)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Step 3: Email Subject & Body */}
            <div className="space-y-3 p-4 rounded-lg bg-surface-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-accent flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" /> Reminder email message
                </Label>
                <div className="flex items-center gap-2">
                  {(reminderSubject !== REMINDER_DEFAULT_SUBJECT ||
                    reminderBody !== REMINDER_DEFAULT_BODY) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setReminderSubject(REMINDER_DEFAULT_SUBJECT);
                        setReminderBody(REMINDER_DEFAULT_BODY);
                      }}
                      className="h-7 text-xs text-text-muted hover:text-text-primary px-2"
                    >
                      <RotateCcw className="h-3 w-3 mr-1" /> Reset default
                    </Button>
                  )}
                  <Tabs
                    value={reminderTab}
                    onValueChange={(v) => setReminderTab(v as "edit" | "preview")}
                    className="w-auto"
                  >
                    <TabsList className="bg-surface-1 h-7 p-0.5 border border-border">
                      <TabsTrigger value="edit" className="text-xs h-6 px-2.5">
                        Edit
                      </TabsTrigger>
                      <TabsTrigger value="preview" className="text-xs h-6 px-2.5">
                        Preview
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reminder-subject" className="text-xs text-text-secondary font-medium">
                  Subject line
                </Label>
                <Input
                  id="reminder-subject"
                  value={reminderSubject}
                  onChange={(e) => setReminderSubject(e.target.value)}
                  className="text-sm"
                />
              </div>

              {reminderTab === "edit" ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between flex-wrap gap-1">
                    <Label htmlFor="reminder-body" className="text-xs text-text-secondary font-medium">
                      Email body
                    </Label>
                    <span className="text-xs text-text-muted">
                      Placeholders:{" "}
                      <code className="text-accent font-mono bg-surface-1 px-1 py-0.5 rounded border border-border">
                        {"{{first_name}}"}
                      </code>{" "}
                      <code className="text-accent font-mono bg-surface-1 px-1 py-0.5 rounded border border-border">
                        {"{{balance}}"}
                      </code>{" "}
                      <code className="text-accent font-mono bg-surface-1 px-1 py-0.5 rounded border border-border">
                        {"{{code}}"}
                      </code>
                    </span>
                  </div>
                  <Textarea
                    id="reminder-body"
                    rows={6}
                    value={reminderBody}
                    onChange={(e) => setReminderBody(e.target.value)}
                    className="text-sm font-sans leading-relaxed min-h-[140px]"
                  />
                </div>
              ) : (
                /* Live Preview of Reminder Email */
                (() => {
                  const sample = validSelectedRecipients[0]?.credit || matchingReminderCredits[0];
                  const sampleName = sample?.agent_name || "Alex Morgan";
                  const sampleFirst = sampleName.trim().split(/\s+/)[0] || "Alex";
                  const sampleBalance = sample ? `$${Number(sample.balance).toFixed(2)}` : "$50.00";
                  const sampleAmount = sample ? `$${Number(sample.amount).toFixed(2)}` : "$50.00";
                  const sampleCode = sample?.gift_card_code || "MSREG-SWAG-CODE";
                  const sampleEmail = sample ? resolveCreditEmail(sample) : "agent@example.com";

                  const interpolate = (str: string) =>
                    str
                      .replace(/\$?\{\{\s*balance\s*\}\}|\$?\[\s*balance\s*\]/gi, sampleBalance)
                      .replace(/\$?\{\{\s*amount\s*\}\}|\$?\[\s*amount\s*\]/gi, sampleAmount)
                      .replace(/\{\{\s*first_name\s*\}\}|\[\s*first_name\s*\]/gi, sampleFirst)
                      .replace(/\{\{\s*name\s*\}\}|\[\s*name\s*\]/gi, sampleName)
                      .replace(/\{\{\s*code\s*\}\}|\[\s*code\s*\]/gi, sampleCode);

                  return (
                    <div className="rounded-lg border border-border bg-[#0C0F17] p-5 text-foreground text-sm space-y-3 font-sans">
                      <div className="pb-2.5 flex items-center justify-between text-xs text-muted-foreground">
                        <div>
                          <span className="text-muted-foreground font-medium">Previewing for:</span>{" "}
                          {sampleName} ({sampleEmail || "no email"})
                        </div>
                        <div>
                          <span className="text-muted-foreground font-medium">Store:</span> www.msregswag.com
                        </div>
                      </div>
                      <div className="font-semibold text-foreground text-base">
                        {interpolate(reminderSubject)}
                      </div>
                      <div className="whitespace-pre-wrap text-foreground leading-relaxed py-1 text-sm">
                        {interpolate(reminderBody)}
                      </div>
                      <div className="bg-[#131826] border border-warning-line rounded-lg p-4 text-center my-2 space-y-1">
                        <div className="text-xs font-semibold text-warning">
                          Your gift card code
                        </div>
                        <div className="tabular-nums text-xl font-semibold text-foreground">
                          {sampleCode}
                        </div>
                        <div className="text-xs text-foreground">
                          Available balance:{" "}
                          <span className="text-success font-semibold">{sampleBalance}</span>
                        </div>
                        <div className="pt-2">
                          <span className="inline-block bg-primary text-primary-foreground text-xs font-semibold px-4 py-2 rounded-lg">
                            Shop Swag Store → (www.msregswag.com)
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsReminderOpen(false)}
                className="border-border text-text-secondary hover:bg-surface-2 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-primary text-primary-foreground hover:bg-primary-hover font-semibold text-xs"
                disabled={
                  sendRemindersMutation.isPending ||
                  validSelectedRecipients.length === 0 ||
                  !config?.hasResend
                }
              >
                <Send className="h-3.5 w-3.5 mr-1.5" />
                {sendRemindersMutation.isPending
                  ? "Sending reminders…"
                  : `Send Email to ${validSelectedRecipients.length} ${
                      validSelectedRecipients.length === 1 ? "Agent" : "Agents"
                    }`}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
