import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Store,
  Search,
  Phone,
  Mail,
  Globe,
  Star,
  FileDown,
  Plus,
  Flag,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { AccessGate, AgentHeader, LockButton } from "@/components/agent-page";
import { SegmentedControl } from "@/components/segmented-control";
import {
  listPublicVendors,
  submitPublicVendorRequest,
  verifyToolboxCode,
} from "@/lib/toolbox-public.functions";
import type { Vendor, VendorCategory } from "@/lib/vendors";
import {
  VENDOR_REGIONS,
  MSREG_CORE_VALUES,
  getRegionShortLabel,
  formatPhoneNumber,
  filterVendors,
} from "@/lib/vendors";
import { generateVendorGuidePdf } from "@/lib/vendors-pdf";

export const Route = createFileRoute("/vendor-guide")({
  ssr: false,
  component: PublicVendorsPage,
  head: () => ({
    meta: [
      { title: "Vendor guide — MSREG Hub" },
      { name: "description", content: "Trusted home services and local vendor resource directory." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

const STORAGE_KEY = "msreg-toolbox-token";
const AGENT_NAME_KEY = "msreg-agent-name";
const AGENT_EMAIL_KEY = "msreg-agent-email";
const AGENT_PHONE_KEY = "msreg-agent-phone";

function PublicVendorsPage() {
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    try {
      const t = localStorage.getItem(STORAGE_KEY);
      if (t) setToken(t);
    } catch {}
  }, []);

  if (!token) {
    return (
      <Gate
        onUnlock={(t) => {
          try {
            localStorage.setItem(STORAGE_KEY, t);
          } catch {}
          setToken(t);
        }}
      />
    );
  }

  return (
    <VendorsDirectory
      token={token}
      onLock={() => {
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch {}
        setToken(null);
      }}
    />
  );
}

/* -------- Access Gate -------- */
function Gate({ onUnlock }: { onUnlock: (token: string) => void }) {
  const verifyCode = useServerFn(verifyToolboxCode);
  return (
    <AccessGate
      title="Vendor guide"
      description="Contractors and services we trust, ready to share with a client."
      submitLabel="Continue"
      onSubmit={async (code) => {
        const { token } = await verifyCode({ data: { code } });
        onUnlock(token);
      }}
    />
  );
}

/* -------- Main Vendors Directory -------- */
function VendorsDirectory({ token, onLock }: { token: string; onLock: () => void }) {
  const qc = useQueryClient();
  const fetchVendors = useServerFn(listPublicVendors);
  const submitRequest = useServerFn(submitPublicVendorRequest);

  // Filters
  const [selectedRegion, setSelectedRegion] = useState<string>("st_robert_rolla");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Modals
  const [isRecommendOpen, setIsRecommendOpen] = useState(false);
  const [isExportPdfOpen, setIsExportPdfOpen] = useState(false);
  const [flagVendor, setFlagVendor] = useState<Vendor | null>(null);

  // User details state (for request forms and PDF export)
  const [agentName, setAgentName] = useState("");
  const [agentEmail, setAgentEmail] = useState("");
  const [agentPhone, setAgentPhone] = useState("");

  useEffect(() => {
    try {
      setAgentName(localStorage.getItem(AGENT_NAME_KEY) || "");
      setAgentEmail(localStorage.getItem(AGENT_EMAIL_KEY) || "");
      setAgentPhone(localStorage.getItem(AGENT_PHONE_KEY) || "");
    } catch {}
  }, []);

  const saveAgentDetails = (name: string, email: string, phone?: string) => {
    try {
      localStorage.setItem(AGENT_NAME_KEY, name.trim());
      localStorage.setItem(AGENT_EMAIL_KEY, email.trim().toLowerCase());
      if (phone) localStorage.setItem(AGENT_PHONE_KEY, phone.trim());
    } catch {}
    setAgentName(name.trim());
    setAgentEmail(email.trim().toLowerCase());
    if (phone) setAgentPhone(phone.trim());
  };

  // Recommend Form State
  const [recRegion, setRecRegion] = useState("st_robert_rolla");
  const [recCategoryId, setRecCategoryId] = useState("");
  const [recName, setRecName] = useState("");
  const [recContact, setRecContact] = useState("");
  const [recPhone, setRecPhone] = useState("");
  const [recEmail, setRecEmail] = useState("");
  const [recWebsite, setRecWebsite] = useState("");
  const [recNotes, setRecNotes] = useState("");
  const [recReason, setRecReason] = useState("");
  const [recCoreValues, setRecCoreValues] = useState("");
  const [recAgentName, setRecAgentName] = useState("");
  const [recAgentEmail, setRecAgentEmail] = useState("");

  // Flag Form State
  const [flagType, setFlagType] = useState<"flag" | "remove">("flag");
  const [flagReason, setFlagReason] = useState("");
  const [flagAgentName, setFlagAgentName] = useState("");
  const [flagAgentEmail, setFlagAgentEmail] = useState("");

  // PDF Export State
  const [pdfRegion, setPdfRegion] = useState("all");
  const [pdfCategory, setPdfCategory] = useState("all");
  const [pdfAgentName, setPdfAgentName] = useState("");
  const [pdfAgentPhone, setPdfAgentPhone] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);

  // Queries
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["public-vendors", token],
    queryFn: () => fetchVendors({ data: { token } }),
  });

  const categories = (data?.categories ?? []) as VendorCategory[];
  const vendors = (data?.vendors ?? []) as Vendor[];

  // Filtered List
  const filtered = useMemo(() => {
    return filterVendors(vendors, searchQuery, selectedRegion, selectedCategory);
  }, [vendors, searchQuery, selectedRegion, selectedCategory]);

  // Group filtered vendors by category
  const groupedByCategory = useMemo(() => {
    const map = new Map<string, { category: VendorCategory; vendors: Vendor[] }>();

    // Sort categories by sort_order
    const sortedCats = [...categories].sort((a, b) => a.sort_order - b.sort_order);
    for (const cat of sortedCats) {
      const catVendors = filtered.filter((v) => v.category_id === cat.id);
      if (catVendors.length > 0) {
        map.set(cat.id, { category: cat, vendors: catVendors });
      }
    }

    return Array.from(map.values());
  }, [categories, filtered]);

  // Request Mutation
  const requestMutation = useMutation({
    mutationFn: async (payload: any) => {
      return await submitRequest({
        data: {
          token,
          ...payload,
        },
      });
    },
    onSuccess: (_, vars) => {
      saveAgentDetails(vars.agentName, vars.agentEmail);
      toast.success("Thank you! Your suggestion has been sent to the Ops team for review.");
      setIsRecommendOpen(false);
      setFlagVendor(null);
      // Reset form fields
      setRecName("");
      setRecContact("");
      setRecPhone("");
      setRecEmail("");
      setRecWebsite("");
      setRecNotes("");
      setRecReason("");
      setFlagReason("");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Could not submit request");
    },
  });

  const openRecommendDialog = () => {
    setRecRegion(selectedRegion === "all" ? "st_robert_rolla" : selectedRegion);
    setRecCategoryId(selectedCategory === "all" ? (categories[0]?.id || "") : selectedCategory);
    setRecAgentName(agentName || "");
    setRecAgentEmail(agentEmail || "");
    setIsRecommendOpen(true);
  };

  const openFlagDialog = (v: Vendor) => {
    setFlagVendor(v);
    setFlagType("flag");
    setFlagReason("");
    setFlagAgentName(agentName || "");
    setFlagAgentEmail(agentEmail || "");
  };

  const openPdfDialog = () => {
    setPdfRegion(selectedRegion);
    setPdfCategory(selectedCategory);
    setPdfAgentName(agentName || "");
    setPdfAgentPhone(agentPhone || "");
    setIsExportPdfOpen(true);
  };

  const handleDownloadPdf = async () => {
    setPdfBusy(true);
    try {
      saveAgentDetails(pdfAgentName, agentEmail, pdfAgentPhone);
      await generateVendorGuidePdf({
        vendors,
        categories,
        regionFilter: pdfRegion,
        categoryFilter: pdfCategory,
        agentName: pdfAgentName,
        agentPhone: pdfAgentPhone,
      });
      setIsExportPdfOpen(false);
      toast.success("PDF Vendor Guide downloaded!");
    } catch (e: any) {
      toast.error("Could not generate PDF");
    }
    setPdfBusy(false);
  };

  return (
    <div className="relative min-h-screen bg-bg text-text-primary overflow-x-hidden">
      

      

      <AgentHeader
        title="Vendor guide"
        actions={
          <>
            <Button variant="ghost" onClick={openPdfDialog} aria-label="Make a PDF for a client">
              <FileDown aria-hidden />
              <span className="hidden sm:inline">Client PDF</span>
            </Button>
            <Button onClick={openRecommendDialog}>
              <Plus aria-hidden />
              <span className="hidden sm:inline">Recommend a vendor</span>
              <span className="sm:hidden">Add</span>
            </Button>
            <LockButton onLock={onLock} />
          </>
        }
      />

      <main className="mx-auto max-w-6xl space-y-5 px-4 pb-20 pt-6 sm:px-6">
        <h1 className="sr-only">Vendor guide</h1>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="Search vendors"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, trade or phone"
              className="h-11 pl-9"
            />
          </div>
            <Select value={selectedCategory} onValueChange={setSelectedCategory}>
              <SelectTrigger className="h-11 sm:w-56" aria-label="Category">
                <SelectValue placeholder="All categories" />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value="all">All categories</SelectItem>
                {categories.map((c) => {
                  const count = vendors.filter(
                    (v) =>
                      v.category_id === c.id &&
                      (selectedRegion === "all" || v.region === selectedRegion),
                  ).length;
                  return (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} ({count})
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            label="Region"
            value={selectedRegion}
            onChange={setSelectedRegion}
            options={[
              ...VENDOR_REGIONS.map((r) => ({ value: r.key as string, label: r.shortLabel })),
              { value: "all", label: "All regions" },
            ]}
          />
          <p className="text-sm text-muted-foreground" role="status">
            {filtered.length} {filtered.length === 1 ? "vendor" : "vendors"}
          </p>
        </div>

        {/* Vendors Content */}
        {isLoading ? (
          <div className="py-20 text-center text-text-secondary flex flex-col items-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-accent" />
            <p className="text-sm font-medium">Loading trusted vendors…</p>
          </div>
        ) : isError ? (
          <Card className="p-8 text-center border-dashed border-border bg-surface-1">
            <AlertCircle className="h-8 w-8 text-danger mx-auto mb-2" />
            <p className="text-sm font-semibold text-text-primary">Could not load vendor directory.</p>
            <Button onClick={() => refetch()} variant="outline" size="sm" className="mt-3 border-border text-text-primary">
              Try again
            </Button>
          </Card>
        ) : groupedByCategory.length === 0 ? (
          <Card className="p-12 text-center text-sm border-dashed border-border bg-surface-1">
            <Store className="h-10 w-10 text-text-muted mx-auto mb-2 opacity-60" />
            <p className="font-semibold text-base text-text-primary">No vendors found</p>
            <p className="text-xs mt-1 text-text-secondary">
              Try adjusting your search terms, changing the region, or selecting "All Categories".
            </p>
            <Button
              onClick={openRecommendDialog}
              size="sm"
              className="mt-4 bg-primary text-primary-foreground hover:bg-primary-hover font-semibold text-xs"
            >
              <Plus className="h-3.5 w-3.5 mr-1" /> Recommend a vendor
            </Button>
          </Card>
        ) : (
          <div className="space-y-8">
            {groupedByCategory.map(({ category, vendors: catVendors }) => (
              <section key={category.id} className="space-y-3">
                <div className="flex items-center justify-between pb-2.5">
                  <div className="flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg bg-surface-2 text-muted-foreground flex items-center justify-center font-semibold text-xs">
                      <Wrench className="h-3.5 w-3.5" />
                    </div>
                    <h2 className="text-base font-semibold text-text-primary">
                      {category.name}
                    </h2>
                    <Badge variant="outline" className="text-xs text-text-muted border-border ml-1">
                      {catVendors.length}
                    </Badge>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {catVendors.map((vendor) => (
                    <VendorCard
                      key={vendor.id}
                      vendor={vendor}
                      onFlag={() => openFlagDialog(vendor)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      {/* Recommend / Add Vendor Modal */}
      <Dialog open={isRecommendOpen} onOpenChange={setIsRecommendOpen}>
        <DialogContent className="max-w-lg bg-surface-1 border-border text-text-primary">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold text-text-primary flex items-center gap-2">
              <Plus className="h-5 w-5 text-muted-foreground" />
              Recommend a trusted vendor
            </DialogTitle>
            <DialogDescription className="text-xs text-text-secondary">
              Know an awesome contractor or service provider? Submit their details and our Ops team will review and add them to the team directory.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 pt-2 max-h-[70vh] overflow-y-auto pr-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-text-secondary">Region *</label>
                <Select value={recRegion} onValueChange={setRecRegion}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-surface-1 border-border text-text-primary">
                    {VENDOR_REGIONS.map((r) => (
                      <SelectItem key={r.key} value={r.key} className="text-xs">
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-text-secondary">Category *</label>
                <Select value={recCategoryId} onValueChange={setRecCategoryId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent className="max-h-60 bg-surface-1 border-border text-text-primary">
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-text-secondary">Vendor / company name *</label>
              <Input
                value={recName}
                onChange={(e) => setRecName(e.target.value)}
                placeholder="e.g. Apex Roofing & Gutters"
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-text-secondary">Primary contact person</label>
                <Input
                  value={recContact}
                  onChange={(e) => setRecContact(e.target.value)}
                  placeholder="e.g. John Smith"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-text-secondary">Phone number *</label>
                <Input
                  value={recPhone}
                  onChange={(e) => setRecPhone(e.target.value)}
                  placeholder="e.g. 573-555-1234"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-text-secondary">Email</label>
                <Input
                  type="email"
                  value={recEmail}
                  onChange={(e) => setRecEmail(e.target.value)}
                  placeholder="contact@apexroofing.com"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-text-secondary">Website</label>
                <Input
                  value={recWebsite}
                  onChange={(e) => setRecWebsite(e.target.value)}
                  placeholder="https://apexroofing.com"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-text-secondary">Specialties / pricing / notes</label>
              <Input
                value={recNotes}
                onChange={(e) => setRecNotes(e.target.value)}
                placeholder="e.g. 24/7 emergency service, specialized in metal roofs"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-text-primary flex items-center gap-1.5">
                <Star className="h-3.5 w-3.5 text-muted-foreground fill-current" />
                What core values do they represent? *
              </label>
              <div className="flex flex-wrap gap-1.5 pb-0.5">
                {MSREG_CORE_VALUES.map((val) => {
                  const isSelected = recCoreValues.includes(val);
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          const parts = recCoreValues.split(", ").filter((x) => x.trim() && x.trim() !== val);
                          setRecCoreValues(parts.join(", "));
                        } else {
                          const parts = recCoreValues ? recCoreValues.split(", ").filter(Boolean) : [];
                          parts.push(val);
                          setRecCoreValues(parts.join(", "));
                        }
                      }}
                      className={cn(
                        "text-xs px-2.5 py-1 rounded-md border transition-colors cursor-pointer font-medium",
                        isSelected
                          ? "bg-primary text-primary-foreground font-semibold border-accent"
                          : "bg-surface-2 border-border text-text-secondary hover:text-text-primary hover:border-text-muted"
                      )}
                    >
                      {isSelected ? "✓ " : "+ "}{val}
                    </button>
                  );
                })}
              </div>
              <Textarea
                value={recCoreValues}
                onChange={(e) => setRecCoreValues(e.target.value)}
                placeholder="Click the core value chips above or add specific notes on how they embody these values..."
                className="text-xs h-14"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-text-secondary">
                Why do you recommend them? *
              </label>
              <Textarea
                value={recReason}
                onChange={(e) => setRecReason(e.target.value)}
                placeholder="e.g. Used them for 3 client transactions, always on time, very fair pricing."
                className="text-xs h-14"
              />
            </div>

            <div className="pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-text-secondary">Your name *</label>
                <Input
                  value={recAgentName}
                  onChange={(e) => setRecAgentName(e.target.value)}
                  placeholder="Agent name"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-text-secondary">Your email *</label>
                <Input
                  type="email"
                  value={recAgentEmail}
                  onChange={(e) => setRecAgentEmail(e.target.value)}
                  placeholder="agent@mattsmithrealestategroup.com"
                  className="h-9 text-xs"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsRecommendOpen(false)}
              className="text-xs border-border text-text-secondary"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (!recName.trim()) return toast.error("Please enter a vendor name");
                if (!recPhone.trim()) return toast.error("Please enter a phone number");
                if (!recCoreValues.trim()) return toast.error("Please answer what core values this vendor represents");
                if (!recReason.trim()) return toast.error("Please state why you recommend them");
                if (!recAgentName.trim() || !recAgentEmail.trim()) {
                  return toast.error("Please enter your name and email");
                }

                requestMutation.mutate({
                  requestType: "add",
                  vendorName: recName.trim(),
                  region: recRegion,
                  categoryId: recCategoryId || null,
                  primaryContact: recContact.trim() || null,
                  phone: recPhone.trim(),
                  email: recEmail.trim() || null,
                  website: recWebsite.trim() || null,
                  specialtyNotes: recNotes.trim() || null,
                  coreValues: recCoreValues.trim(),
                  reason: recReason.trim(),
                  agentName: recAgentName.trim(),
                  agentEmail: recAgentEmail.trim().toLowerCase(),
                });
              }}
              disabled={requestMutation.isPending}
              className="bg-primary text-primary-foreground hover:bg-primary-hover text-xs font-semibold"
            >
              {requestMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <CheckCircle2 className="h-3.5 w-3.5 mr-1" />}
              Submit recommendation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Flag / Report Vendor Modal */}
      <Dialog open={!!flagVendor} onOpenChange={(open) => !open && setFlagVendor(null)}>
        <DialogContent className="max-w-md bg-surface-1 border-danger-line text-text-primary">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold text-text-primary flex items-center gap-2">
              <Flag className="h-5 w-5 text-danger" />
              Report / request removal: {flagVendor?.name}
            </DialogTitle>
            <DialogDescription className="text-xs text-text-secondary">
              Let the Ops team know if a vendor is no longer in business, unresponsive, or provided poor service.
            </DialogDescription>
          </DialogHeader>

          {flagVendor && (
            <div className="space-y-3 pt-2">
              <div className="p-3 bg-surface-2 rounded-lg text-xs space-y-1">
                <div className="font-semibold text-text-primary">{flagVendor.name}</div>
                <div className="text-text-secondary">{getRegionShortLabel(flagVendor.region)} • {flagVendor.phone}</div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-text-secondary">Action type</label>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={flagType === "flag" ? "secondary" : "outline"}
                    size="sm"
                    onClick={() => setFlagType("flag")}
                    className={cn("text-xs h-8", flagType === "flag" && "border-warning-line bg-warning-subtle text-warning")}
                  >
                    Flag feedback
                  </Button>
                  <Button
                    type="button"
                    variant={flagType === "remove" ? "secondary" : "outline"}
                    size="sm"
                    onClick={() => setFlagType("remove")}
                    className={cn("text-xs h-8", flagType === "remove" && "border-danger-line bg-danger-subtle text-danger")}
                  >
                    Request removal
                  </Button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-text-secondary">
                  Reason / What happened? *
                </label>
                <Textarea
                  value={flagReason}
                  onChange={(e) => setFlagReason(e.target.value)}
                  placeholder="e.g. Phone number is disconnected, client had a negative experience with quality..."
                  className="text-xs h-20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-text-secondary">Your name *</label>
                  <Input
                    value={flagAgentName}
                    onChange={(e) => setFlagAgentName(e.target.value)}
                    placeholder="Agent name"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-text-secondary">Your email *</label>
                  <Input
                    type="email"
                    value={flagAgentEmail}
                    onChange={(e) => setFlagAgentEmail(e.target.value)}
                    placeholder="agent@mattsmithrealestategroup.com"
                    className="h-9 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setFlagVendor(null)}
              className="text-xs border-border text-text-secondary"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (!flagReason.trim()) return toast.error("Please explain your reason");
                if (!flagAgentName.trim() || !flagAgentEmail.trim()) {
                  return toast.error("Please enter your name and email");
                }

                requestMutation.mutate({
                  requestType: flagType,
                  vendorId: flagVendor!.id,
                  vendorName: flagVendor!.name,
                  region: flagVendor!.region,
                  categoryId: flagVendor!.category_id,
                  reason: flagReason.trim(),
                  agentName: flagAgentName.trim(),
                  agentEmail: flagAgentEmail.trim().toLowerCase(),
                });
              }}
              disabled={requestMutation.isPending}
              className={cn("text-xs font-semibold", flagType === "remove" ? "bg-danger hover:bg-danger text-on-status" : "bg-warning hover:bg-warning text-on-status")}
            >
              {requestMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Flag className="h-3.5 w-3.5 mr-1" />}
              Submit report
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PDF Print Export Dialog */}
      <Dialog open={isExportPdfOpen} onOpenChange={setIsExportPdfOpen}>
        <DialogContent className="max-w-md bg-surface-1 border-border text-text-primary">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold text-text-primary flex items-center gap-2">
              <FileDown className="h-5 w-5 text-muted-foreground" />
              Print / export vendor guide PDF
            </DialogTitle>
            <DialogDescription className="text-xs text-text-secondary">
              Generate a high-quality, printable PDF handout with MSREG branding to bring to listing appointments or give to clients.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-text-secondary">Region</label>
              <Select value={pdfRegion} onValueChange={setPdfRegion}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-surface-1 border-border text-text-primary">
                  <SelectItem value="all">All service areas</SelectItem>
                  {VENDOR_REGIONS.map((r) => (
                    <SelectItem key={r.key} value={r.key} className="text-xs">
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-text-secondary">Category scope</label>
              <Select value={pdfCategory} onValueChange={setPdfCategory}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-60 bg-surface-1 border-border text-text-primary">
                  <SelectItem value="all">Full directory (all categories)</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="text-xs">
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="pt-3 space-y-2">
              <div className="text-xs font-semibold text-accent">Agent branding (optional footer)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-xs text-text-secondary font-medium">Your name</label>
                  <Input
                    value={pdfAgentName}
                    onChange={(e) => setPdfAgentName(e.target.value)}
                    placeholder="e.g. Jane Doe"
                    className="h-8 text-xs mt-0.5"
                  />
                </div>
                <div>
                  <label className="text-xs text-text-secondary font-medium">Your cell phone</label>
                  <Input
                    value={pdfAgentPhone}
                    onChange={(e) => setPdfAgentPhone(e.target.value)}
                    placeholder="e.g. 573-555-1234"
                    className="h-8 text-xs mt-0.5"
                  />
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsExportPdfOpen(false)}
              className="text-xs border-border text-text-secondary"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleDownloadPdf}
              disabled={pdfBusy}
              className="bg-primary text-primary-foreground hover:bg-primary-hover text-xs font-semibold"
            >
              {pdfBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <FileDown className="h-3.5 w-3.5 mr-1" />}
              Generate & download PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* -------- Vendor card -------- */
function VendorCard({ vendor, onFlag }: { vendor: Vendor; onFlag: () => void }) {
  const contactLink =
    "inline-flex min-h-9 items-center gap-1.5 text-sm underline-offset-4 hover:underline pointer-coarse:min-h-11";

  return (
    <div className="flex flex-col rounded-lg border border-border bg-surface-1 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold leading-snug">{vendor.name}</h3>
          <p className="mt-0.5 text-sm text-text-secondary">
            {[vendor.primary_contact, getRegionShortLabel(vendor.region)].filter(Boolean).join(", ")}
          </p>
        </div>
        {vendor.is_preferred && (
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-text-secondary">
            <Star className="h-3.5 w-3.5 fill-current text-accent" /> Preferred
          </span>
        )}
      </div>

      {vendor.specialty_notes && (
        <p className="mt-2 text-sm leading-relaxed text-text-secondary">{vendor.specialty_notes}</p>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-x-5 pt-3">
        <a href={`tel:${vendor.phone}`} className={cn(contactLink, "font-medium tabular-nums")}>
          <Phone className="h-4 w-4 text-text-muted" />
          {formatPhoneNumber(vendor.phone)}
        </a>
        {vendor.email && (
          <a href={`mailto:${vendor.email}`} className={contactLink}>
            <Mail className="h-4 w-4 text-text-muted" /> Email
          </a>
        )}
        {vendor.website && (
          <a
            href={vendor.website.startsWith("http") ? vendor.website : `https://${vendor.website}`}
            target="_blank"
            rel="noopener noreferrer"
            className={contactLink}
          >
            <Globe className="h-4 w-4 text-text-muted" /> Website
          </a>
        )}
        <button
          type="button"
          onClick={onFlag}
          className="ml-auto min-h-9 text-xs text-text-secondary underline-offset-4 hover:text-foreground hover:underline pointer-coarse:min-h-11"
        >
          Report a problem
        </button>
      </div>
    </div>
  );
}
