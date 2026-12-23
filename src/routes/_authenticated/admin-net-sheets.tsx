import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Calculator, Eye, FileText, Search, Download, Plus, Building } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/page-header";
import { generateSellerNetPdf } from "@/lib/generate-seller-net-pdf";

export const Route = createFileRoute("/_authenticated/admin-net-sheets")({
  ssr: false,
  component: AdminNetSheetsPage,
  head: () => ({
    meta: [{ title: "Net sheets — MSREG Hub" }],
  }),
});

interface NetSheetRecord {
  id: string;
  agent_id: string;
  property_address: string;
  agent_name: string;
  agent_cell: string | null;
  agent_email: string | null;
  office_address: string | null;
  office_phone: string | null;
  num_scenarios: number;
  sheet_data: any;
  created_at: string;
  updated_at: string;
}

function formatCurrency(amount: number): string {
  if (isNaN(amount)) return "$0";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

function AdminNetSheetsPage() {
  const { isAdmin, roles } = useAuth();
  const isOperations =
    roles.includes("marketing_coordinator") ||
    roles.includes("client_care") ||
    roles.includes("admin") ||
    isAdmin;
  const canAccess = isOperations;

  const [search, setSearch] = useState("");
  const [selectedSheet, setSelectedSheet] = useState<NetSheetRecord | null>(null);

  const { data: sheets = [], isLoading } = useQuery({
    queryKey: ["admin-all-net-sheets"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("seller_net_sheets")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      return (data ?? []) as NetSheetRecord[];
    },
    enabled: canAccess,
  });

  const filteredSheets = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return sheets;
    return sheets.filter((s) => {
      const sellerLastName = (
        s.sheet_data?.seller_last_name ??
        (s as any).seller_last_name ??
        ""
      ).toLowerCase();
      return (
        (s.property_address ?? "").toLowerCase().includes(q) ||
        (s.agent_name ?? "").toLowerCase().includes(q) ||
        (s.agent_email ?? "").toLowerCase().includes(q) ||
        sellerLastName.includes(q)
      );
    });
  }, [sheets, search]);

  const uniqueAgentsCount = useMemo(() => {
    const set = new Set<string>();
    sheets.forEach((s) => {
      if (s.agent_email) set.add(s.agent_email.toLowerCase());
      else if (s.agent_name) set.add(s.agent_name.toLowerCase());
    });
    return set.size;
  }, [sheets]);

  const multiScenarioCount = useMemo(() => {
    return sheets.filter((s) => (s.num_scenarios ?? 1) > 1).length;
  }, [sheets]);

  if (!canAccess) {
    return (
      <div className="p-8 max-w-xl mx-auto text-center space-y-4 pt-16">
        <div className="p-3 w-12 h-12 rounded-full bg-danger-subtle text-danger mx-auto flex items-center justify-center">
          <Calculator className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-semibold">Access restricted</h1>
        <p className="text-sm text-muted-foreground">
          This operations view displays all agent worksheets across the brokerage and is reserved
          for Administrative, Marketing Operations, and Client Care team members.
        </p>
        <div className="pt-2">
          <Link to="/seller-net-proceeds">
            <Button className="bg-primary text-primary-foreground font-semibold hover:bg-primary-hover">
              Open public net sheet calculator
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <PageHeader
        title="Net sheets"
        description="Every net sheet agents have saved. Open one to check the numbers or download the PDF."
        actions={
          <div className="flex items-center gap-2">
            <Link to="/seller-net-proceeds">
              <Button className="bg-primary text-primary-foreground font-semibold hover:bg-primary-hover h-9">
                <Plus className="h-4 w-4 mr-1.5" /> New net sheet
              </Button>
            </Link>
          </div>
        }
      />

      {/* Filter / Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Agent, seller or address"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="text-xs text-muted-foreground tabular-nums self-center sm:self-auto">
          {search ? `${filteredSheets.length} of ${sheets.length}` : `${sheets.length} net sheets`}
        </div>
      </div>

      {isLoading ? (
        <div className="bg-card border border-border rounded-lg p-12 text-center text-muted-foreground text-sm space-y-2">
          <div className="inline-block animate-spin h-6 w-6 border-2 border-accent border-t-transparent rounded-full mb-2" />
          <div>Loading agent net sheets…</div>
        </div>
      ) : filteredSheets.length === 0 ? (
        <div className="bg-card border border-border rounded-lg p-12 text-center space-y-3">
          <FileText className="h-10 w-10 text-muted-foreground mx-auto opacity-50" />
          <div className="font-semibold text-base text-foreground">No seller net sheets found</div>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {search
              ? `No worksheets match "${search}". Try checking for typos or searching a different term.`
              : "No agents have created and saved net sheets in the database yet."}
          </p>
          {search && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSearch("")}
              className="text-xs h-8 mt-2"
            >
              Clear search
            </Button>
          )}
        </div>
      ) : (
        <div className="bg-card border border-border rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-surface-2 border-b border-border text-muted-foreground text-xs font-semibold">
                <tr>
                  <th className="p-3.5 pl-4">Agent</th>
                  <th className="p-3.5">Property address</th>
                  <th className="p-3.5">Date created</th>
                  <th className="p-3.5">Price scenarios</th>
                  <th className="p-3.5 text-right pr-4">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredSheets.map((sheet) => {
                  const data = sheet.sheet_data || {};
                  const dateStr = new Date(sheet.created_at).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  });

                  const p1 = data.scenario1_price ?? 0;
                  const p2 = data.num_scenarios >= 2 ? data.scenario2_price : null;
                  const p3 = data.num_scenarios >= 3 ? data.scenario3_price : null;

                  const initials = (sheet.agent_name || "A")
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase();

                  return (
                    <tr
                      key={sheet.id}
                      className="hover:bg-surface-2 transition-colors group cursor-pointer"
                      onClick={() => setSelectedSheet(sheet)}
                    >
                      <td className="p-3.5 pl-4 font-medium">
                        <div className="flex items-center gap-2.5">
                          <div className="h-8 w-8 rounded-full bg-surface-2 text-muted-foreground font-semibold flex items-center justify-center text-xs shrink-0">
                            {initials}
                          </div>
                          <div>
                            <div className="font-semibold text-foreground group-hover:text-accent transition-colors">
                              {sheet.agent_name || "Unknown Agent"}
                            </div>
                            <div className="text-xs text-muted-foreground tabular-nums">
                              {sheet.agent_email || "No email on file"}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5">
                        <div className="font-semibold text-foreground flex items-center gap-1.5">
                          <Building className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <span>{sheet.property_address || "Untitled Property"}</span>
                        </div>
                        {data.seller_last_name ? (
                          <div className="text-xs text-accent font-medium mt-0.5">
                            Seller: {data.seller_last_name}
                          </div>
                        ) : sheet.office_address ? (
                          <div className="text-xs text-muted-foreground truncate max-w-xs mt-0.5">
                            {sheet.office_address}
                          </div>
                        ) : null}
                      </td>
                      <td className="p-3.5 text-muted-foreground tabular-nums">
                        <div>{dateStr}</div>
                        <div className="text-xs text-muted-foreground">
                          {new Date(sheet.created_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </td>
                      <td className="p-3.5 tabular-nums text-accent font-semibold">
                        <div className="flex items-center gap-1 flex-wrap">
                          <span className="bg-accent-subtle px-1.5 py-0.5 rounded">
                            {formatCurrency(p1)}
                          </span>
                          {p2 !== null && (
                            <span className="bg-surface-2 text-foreground px-1.5 py-0.5 rounded border border-border">
                              {formatCurrency(p2)}
                            </span>
                          )}
                          {p3 !== null && (
                            <span className="bg-surface-2 text-foreground px-1.5 py-0.5 rounded border border-border">
                              {formatCurrency(p3)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3.5 text-right pr-4">
                        <div
                          className="flex items-center justify-end gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSelectedSheet(sheet)}
                            className="text-xs h-8 border-border hover:border-text-muted"
                          >
                            <Eye className="h-3.5 w-3.5 mr-1 text-muted-foreground" /> View
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              const toastId = toast.loading("Generating PDF…");
                              try {
                                await generateSellerNetPdf(sheet.sheet_data);
                                toast.success("PDF Downloaded!", { id: toastId });
                              } catch {
                                toast.error("Failed to generate PDF", { id: toastId });
                              }
                            }}
                            className="text-xs h-8 border-border hover:bg-surface-2"
                            title="Export PDF"
                          >
                            <Download className="h-3.5 w-3.5 text-muted-foreground" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Read-Only Inspection Modal */}
      <Dialog open={!!selectedSheet} onOpenChange={(o) => !o && setSelectedSheet(null)}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-foreground flex items-center justify-between pr-6">
              <span className="flex items-center gap-2">
                <Calculator className="h-5 w-5 text-muted-foreground" />
                Worksheet inspection
              </span>
              {selectedSheet?.sheet_data && (
                <Button
                  size="sm"
                  onClick={async () => {
                    const toastId = toast.loading("Generating PDF…");
                    try {
                      await generateSellerNetPdf(selectedSheet.sheet_data);
                      toast.success("PDF Downloaded!", { id: toastId });
                    } catch {
                      toast.error("Failed to generate PDF", { id: toastId });
                    }
                  }}
                  className="bg-primary text-primary-foreground font-semibold hover:bg-primary-hover h-8 text-xs"
                >
                  <Download className="h-3.5 w-3.5 mr-1.5" /> Export client PDF
                </Button>
              )}
            </DialogTitle>
          </DialogHeader>

          {selectedSheet && <ReadOnlySheetViewer sheet={selectedSheet} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ReadOnlySheetViewer({ sheet }: { sheet: NetSheetRecord }) {
  const data = sheet.sheet_data || {};
  const num = data.num_scenarios || 1;

  const calculateScenario = (salesPrice: number) => {
    const isSub50k = salesPrice > 0 && salesPrice <= 50000;
    const listingComm =
      data.listing_comm_type === "flat" && isSub50k
        ? (data.listing_comm_flat_fee ?? 1500)
        : salesPrice * ((data.listing_comm_pct || 0) / 100);
    const sellingComm =
      data.selling_comm_type === "flat" && isSub50k
        ? (data.selling_comm_flat_fee ?? 1500)
        : salesPrice * ((data.selling_comm_pct || 0) / 100);
    const totalComm = listingComm + sellingComm;

    const fixedCosts =
      (data.mortgage_payoff_1 || data.mortgage_payoff_1_1 || 0) +
      (data.mortgage_payoff_2 || data.mortgage_payoff_2_1 || 0) +
      (data.closing_protection_letter || data.closing_protection_letter_1 || 0) +
      (data.seller_title_closing_fee || data.seller_title_closing_fee_1 || 0) +
      (data.title_search_fee || data.title_search_fee_1 || 0) +
      (data.warranty_deed_fee || data.warranty_deed_fee_1 || 0) +
      (data.termite_letter || data.termite_letter_1 || 0) +
      (data.inspections || data.inspections_1 || 0) +
      (data.home_warranty || data.home_warranty_1 || 0) +
      (data.transaction_fee || data.transaction_fee_1 || 0) +
      (data.estimated_taxes || data.estimated_taxes_1 || 0) +
      (data.miscellaneous || data.miscellaneous_1 || 0) +
      (data.seller_concessions || data.seller_concessions_1 || 0);

    const totalSellingCosts = totalComm + fixedCosts;
    const cashToSeller = salesPrice - totalSellingCosts;

    return { salesPrice, listingComm, sellingComm, totalSellingCosts, cashToSeller };
  };

  const c1 = calculateScenario(data.scenario1_price || 0);
  const c2 = calculateScenario(data.scenario2_price || 0);
  const c3 = calculateScenario(data.scenario3_price || 0);

  const activeCalcs = [c1];
  if (num >= 2) activeCalcs.push(c2);
  if (num >= 3) activeCalcs.push(c3);

  const allProceedsNegative = activeCalcs.every((c) => c.cashToSeller < 0);
  const allProceedsPositive = activeCalcs.every((c) => c.cashToSeller >= 0);

  const rowProceedsClasses = allProceedsNegative
    ? "bg-danger-subtle font-semibold border-t-2 border-danger-line text-danger"
    : allProceedsPositive
      ? "bg-success-subtle font-semibold border-t-2 border-success-line text-success"
      : "bg-surface-2 font-semibold border-t-2 border-border text-foreground";

  const labelProceedsClasses = allProceedsNegative
    ? "p-3 text-danger font-semibold"
    : allProceedsPositive
      ? "p-3 text-success font-semibold"
      : "p-3 text-foreground font-semibold";

  const getProceedsCellClasses = (cash: number) => {
    if (cash < 0) {
      return "p-3 text-center tabular-nums text-sm border-l border-danger-line bg-danger-subtle text-danger font-semibold";
    }
    return "p-3 text-center tabular-nums text-sm border-l border-success-line bg-success-subtle text-success font-semibold";
  };

  const getCommLabel = (
    label: string,
    type?: "percent" | "flat",
    flatFee?: number,
    pct?: number,
  ) => {
    if (type === "flat") {
      const allSub50k = activeCalcs.every((c) => c.salesPrice > 0 && c.salesPrice <= 50000);
      const anySub50k = activeCalcs.some((c) => c.salesPrice > 0 && c.salesPrice <= 50000);
      const feeFormatted = `$${(flatFee ?? 1500).toLocaleString()}`;
      if (allSub50k) {
        return `${label} (${feeFormatted} Flat Fee)`;
      } else if (anySub50k) {
        return `${label} (${feeFormatted} Flat Fee on ≤$50k / ${pct}%)`;
      }
    }
    return `${label} (${pct}%)`;
  };

  return (
    <div className="space-y-5 text-xs text-foreground p-1">
      {/* Property & Agent Summary Card */}
      <div className="bg-surface-2 p-4 rounded-lg space-y-3">
        <div className="flex flex-col sm:flex-row justify-between gap-2 pb-3">
          <div>
            <div className="text-xs font-semibold text-accent">
              Property address
            </div>
            <div className="text-base font-semibold text-foreground">
              {sheet.property_address || "Untitled Property"}
            </div>
            {data.seller_last_name && (
              <div className="text-xs text-muted-foreground font-medium mt-0.5">
                Seller: <span className="text-accent font-semibold">{data.seller_last_name}</span>
              </div>
            )}
          </div>
          <div className="text-left sm:text-right">
            <div className="text-xs font-semibold text-muted-foreground">
              Date created
            </div>
            <div className="text-xs tabular-nums text-foreground">
              {new Date(sheet.created_at).toLocaleString()}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-muted-foreground">Agent name:</span>
            <div className="font-semibold text-foreground">{sheet.agent_name}</div>
          </div>
          <div>
            <span className="text-muted-foreground">Agent email:</span>
            <div className="font-semibold text-foreground truncate">
              {sheet.agent_email || "N/A"}
            </div>
          </div>
          <div>
            <span className="text-muted-foreground">Cell phone:</span>
            <div className="font-semibold text-foreground">{sheet.agent_cell || "N/A"}</div>
          </div>
          <div>
            <span className="text-muted-foreground">Office:</span>
            <div className="font-semibold text-foreground truncate">
              {sheet.office_address || "N/A"}
            </div>
          </div>
        </div>
      </div>

      {/* Breakdown Statement Table */}
      <div className="overflow-x-auto border border-border rounded-lg">
        <table className="w-full text-xs text-left">
          <thead className="bg-surface-2 border-b border-border text-foreground">
            <tr>
              <th className="p-3 font-semibold text-xs">Expense item</th>
              <th className="p-3 font-semibold text-xs text-center border-l border-border">
                Scenario 1
              </th>
              {num >= 2 && (
                <th className="p-3 font-semibold text-xs text-center border-l border-border">
                  Scenario 2
                </th>
              )}
              {num >= 3 && (
                <th className="p-3 font-semibold text-xs text-center border-l border-border">
                  Scenario 3
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-card">
            <tr className="font-semibold bg-surface-2">
              <td className="p-2.5 text-foreground">Sales price</td>
              <td className="p-2.5 text-center tabular-nums text-accent border-l border-border">
                {formatCurrency(c1.salesPrice)}
              </td>
              {num >= 2 && (
                <td className="p-2.5 text-center tabular-nums text-accent border-l border-border">
                  {formatCurrency(c2.salesPrice)}
                </td>
              )}
              {num >= 3 && (
                <td className="p-2.5 text-center tabular-nums text-accent border-l border-border">
                  {formatCurrency(c3.salesPrice)}
                </td>
              )}
            </tr>
            <tr>
              <td className="p-2 text-muted-foreground">
                {getCommLabel(
                  "Listing Commission",
                  data.listing_comm_type,
                  data.listing_comm_flat_fee,
                  data.listing_comm_pct,
                )}
              </td>
              <td className="p-2 text-center tabular-nums border-l border-border">
                <div>{formatCurrency(c1.listingComm)}</div>
                {data.listing_comm_type === "flat" &&
                  c1.salesPrice > 0 &&
                  c1.salesPrice <= 50000 && (
                    <span className="text-xs text-accent font-semibold">Flat fee</span>
                  )}
              </td>
              {num >= 2 && (
                <td className="p-2 text-center tabular-nums border-l border-border">
                  <div>{formatCurrency(c2.listingComm)}</div>
                  {data.listing_comm_type === "flat" &&
                    c2.salesPrice > 0 &&
                    c2.salesPrice <= 50000 && (
                      <span className="text-xs text-accent font-semibold">Flat fee</span>
                    )}
                </td>
              )}
              {num >= 3 && (
                <td className="p-2 text-center tabular-nums border-l border-border">
                  <div>{formatCurrency(c3.listingComm)}</div>
                  {data.listing_comm_type === "flat" &&
                    c3.salesPrice > 0 &&
                    c3.salesPrice <= 50000 && (
                      <span className="text-xs text-accent font-semibold">Flat fee</span>
                    )}
                </td>
              )}
            </tr>
            <tr>
              <td className="p-2 text-muted-foreground">
                {getCommLabel(
                  "Selling Commission",
                  data.selling_comm_type,
                  data.selling_comm_flat_fee,
                  data.selling_comm_pct,
                )}
              </td>
              <td className="p-2 text-center tabular-nums border-l border-border">
                <div>{formatCurrency(c1.sellingComm)}</div>
                {data.selling_comm_type === "flat" &&
                  c1.salesPrice > 0 &&
                  c1.salesPrice <= 50000 && (
                    <span className="text-xs text-accent font-semibold">Flat fee</span>
                  )}
              </td>
              {num >= 2 && (
                <td className="p-2 text-center tabular-nums border-l border-border">
                  <div>{formatCurrency(c2.sellingComm)}</div>
                  {data.selling_comm_type === "flat" &&
                    c2.salesPrice > 0 &&
                    c2.salesPrice <= 50000 && (
                      <span className="text-xs text-accent font-semibold">Flat fee</span>
                    )}
                </td>
              )}
              {num >= 3 && (
                <td className="p-2 text-center tabular-nums border-l border-border">
                  <div>{formatCurrency(c3.sellingComm)}</div>
                  {data.selling_comm_type === "flat" &&
                    c3.salesPrice > 0 &&
                    c3.salesPrice <= 50000 && (
                      <span className="text-xs text-accent font-semibold">Flat fee</span>
                    )}
                </td>
              )}
            </tr>
            <tr>
              <td className="p-2 text-muted-foreground">Principal mortgage payoff</td>
              <td className="p-2 text-center tabular-nums border-l border-border" colSpan={num}>
                {formatCurrency(data.mortgage_payoff_1 || data.mortgage_payoff_1_1 || 0)}
              </td>
            </tr>
            {(data.mortgage_payoff_2 > 0 || data.mortgage_payoff_2_1 > 0) && (
              <tr>
                <td className="p-2 text-muted-foreground">Second mortgage payoff</td>
                <td className="p-2 text-center tabular-nums border-l border-border" colSpan={num}>
                  {formatCurrency(data.mortgage_payoff_2 || data.mortgage_payoff_2_1 || 0)}
                </td>
              </tr>
            )}
            <tr>
              <td className="p-2 text-muted-foreground">Title closing fee</td>
              <td className="p-2 text-center tabular-nums border-l border-border" colSpan={num}>
                {formatCurrency(data.seller_title_closing_fee || 0)}
              </td>
            </tr>
            <tr>
              <td className="p-2 text-muted-foreground">Title search fee</td>
              <td className="p-2 text-center tabular-nums border-l border-border" colSpan={num}>
                {formatCurrency(data.title_search_fee || 0)}
              </td>
            </tr>
            <tr>
              <td className="p-2 text-muted-foreground">Transaction fee</td>
              <td className="p-2 text-center tabular-nums border-l border-border" colSpan={num}>
                {formatCurrency(data.transaction_fee || 0)}
              </td>
            </tr>
            <tr>
              <td className="p-2 text-muted-foreground">Estimated taxes</td>
              <td className="p-2 text-center tabular-nums border-l border-border" colSpan={num}>
                {formatCurrency(data.estimated_taxes || 0)}
              </td>
            </tr>
            <tr>
              <td className="p-2 text-muted-foreground">Seller concessions</td>
              <td className="p-2 text-center tabular-nums border-l border-border" colSpan={num}>
                {formatCurrency(data.seller_concessions || 0)}
              </td>
            </tr>

            <tr className="bg-surface-2 font-semibold border-t-2 border-border text-foreground">
              <td className="p-2.5 text-accent font-semibold">TOTAL SELLING COSTS</td>
              <td className="p-2.5 text-center tabular-nums border-l border-border">
                {formatCurrency(c1.totalSellingCosts)}
              </td>
              {num >= 2 && (
                <td className="p-2.5 text-center tabular-nums border-l border-border">
                  {formatCurrency(c2.totalSellingCosts)}
                </td>
              )}
              {num >= 3 && (
                <td className="p-2.5 text-center tabular-nums border-l border-border">
                  {formatCurrency(c3.totalSellingCosts)}
                </td>
              )}
            </tr>

            <tr className={rowProceedsClasses}>
              <td className={labelProceedsClasses}>ESTIMATED CASH TO SELLER</td>
              <td className={getProceedsCellClasses(c1.cashToSeller)}>
                {formatCurrency(c1.cashToSeller)}
              </td>
              {num >= 2 && (
                <td className={getProceedsCellClasses(c2.cashToSeller)}>
                  {formatCurrency(c2.cashToSeller)}
                </td>
              )}
              {num >= 3 && (
                <td className={getProceedsCellClasses(c3.cashToSeller)}>
                  {formatCurrency(c3.cashToSeller)}
                </td>
              )}
            </tr>
          </tbody>
        </table>
      </div>

      <p className="text-xs text-muted-foreground tabular-nums text-center leading-relaxed">
        NOTE: THIS FORM IS INTENDED AS AN ESTIMATE ONLY. IT DOES NOT INCLUDE TAX PRORATION, ESCROW
        ADJUSTMENTS AND OTHER MISCELLANEOUS COSTS SOMETIMES ASSOCIATED WITH CLOSING. MATT SMITH REAL
        ESTATE GROUP/EXP REALTY ACCEPTS NO RESPONSIBILITY FOR THIS ESTIMATE.
      </p>
    </div>
  );
}
