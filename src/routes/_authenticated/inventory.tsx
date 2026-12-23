import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { SegmentedControl } from "@/components/segmented-control";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/page-header";
import { Boxes, Plus, Pencil, AlertTriangle, Trash2, Gift, Shirt, Search } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { confirmAction } from "@/components/confirm-action";

const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"] as const;
const LOW_STOCK = 2;

type InventoryRow = {
  id: string;
  size: string;
  color: string;
  color_hex: string;
  quantity_available: number;
};

type RequestRow = {
  id: string;
  agent_name: string;
  client_first_name: string;
  client_last_name: string;
  shirts: Array<{ size: string; color: string; color_hex: string }>;
  status: "pending" | "fulfilled" | "completed";
  created_at: string;
};

export const Route = createFileRoute("/_authenticated/inventory")({
  beforeLoad: () => {
    return {};
  },
  component: InventoryPage,
  head: () => ({ meta: [{ title: "Closing gifts — MSREG Hub" }] }),
});

const sb = supabase as any;

function InventoryPage() {
  const { isAdmin, roles } = useAuth();
  const isClientCare = roles?.includes("client_care");
  const isMarketing = roles?.includes("marketing_coordinator");
  const canAccess = isAdmin || isClientCare || isMarketing;

  const { data: inventory = [] } = useQuery({
    queryKey: ["closing-gift-inventory-admin"],
    queryFn: async () => {
      const { data, error } = await sb
        .from("closing_gift_inventory")
        .select("id,size,color,color_hex,quantity_available")
        .order("size")
        .order("color");
      if (error) throw error;
      return (data ?? []) as InventoryRow[];
    },
    enabled: canAccess,
  });

  const { data: requests = [] } = useQuery({
    queryKey: ["closing-gift-requests-admin"],
    queryFn: async () => {
      const { data, error } = await sb
        .from("closing_gift_requests")
        .select("id,agent_name,client_first_name,client_last_name,shirts,status,created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as RequestRow[];
    },
    enabled: canAccess,
  });

  const totalUnits = useMemo(
    () => inventory.reduce((sum, r) => sum + (r.quantity_available || 0), 0),
    [inventory],
  );
  const lowStockCount = useMemo(
    () => inventory.filter((r) => r.quantity_available <= LOW_STOCK).length,
    [inventory],
  );
  const pendingRequestsCount = useMemo(
    () => requests.filter((r) => r.status === "pending").length,
    [requests],
  );
  const completedDeliveriesCount = useMemo(
    () => requests.filter((r) => r.status === "completed" || r.status === "fulfilled").length,
    [requests],
  );

  if (!canAccess) {
    return (
      <div className="p-8 max-w-xl mx-auto text-center space-y-4 pt-16">
        <div className="p-3 w-12 h-12 rounded-full bg-surface-2 text-muted-foreground mx-auto flex items-center justify-center">
          <Gift className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-semibold">Closing gifts access</h1>
        <p className="text-sm text-muted-foreground">
          The inventory and fulfillment management panel is restricted to Client Care and Operations
          staff. To order a closing gift package for your clients, please use the agent request form.
        </p>
        <div className="pt-2">
          <Link to="/closing-gift">
            <Button className="bg-primary text-primary-foreground font-semibold hover:bg-primary-hover">
              Submit closing gift request
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <PageHeader
        title="Closing gifts"
        description="Gifts to put together, and the shirts we have on hand."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/closing-gift">
              <Button
                variant="outline"
                size="sm"
                className="h-9 border-border hover:border-text-muted"
              >
                <Gift className="h-4 w-4 mr-1.5 text-muted-foreground" />
                New gift
              </Button>
            </Link>
          </div>
        }
      />

      {/* Main Unified Tabs */}
      <Tabs defaultValue="requests" className="space-y-4">
        <TabsList className="bg-surface-2 p-1 rounded-lg">
          <TabsTrigger
            value="requests"
            className="rounded-lg px-4 py-1.5 text-xs font-semibold gap-2"
          >
            <Gift className="h-3.5 w-3.5 text-muted-foreground" />
            Gifts
            {pendingRequestsCount > 0 && (
              <Badge className="bg-warning-subtle text-warning border-warning-line text-xs px-1.5 py-0 h-4">
                {pendingRequestsCount} new
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger
            value="inventory"
            className="rounded-lg px-4 py-1.5 text-xs font-semibold gap-2"
          >
            <Boxes className="h-3.5 w-3.5 text-muted-foreground" />
            Shirt stock
            {lowStockCount > 0 && (
              <Badge className="bg-danger-subtle text-danger border-danger-line text-xs px-1.5 py-0 h-4">
                {lowStockCount} low
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="requests" className="mt-0 space-y-4">
          <RequestsTab requests={requests} />
        </TabsContent>

        <TabsContent value="inventory" className="mt-0 space-y-4">
          <InventoryTab
            inventory={inventory}
            canEdit={!!isAdmin || !!isClientCare || !!isMarketing}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ============== INVENTORY TAB ==============

function InventoryTab({
  inventory,
  canEdit,
}: {
  inventory: InventoryRow[];
  canEdit: boolean;
}) {
  const qc = useQueryClient();
  const [colorFilter, setColorFilter] = useState<string>("all");
  const [editing, setEditing] = useState<InventoryRow | null>(null);
  const [adding, setAdding] = useState(false);

  const colors = useMemo(() => {
    const set = new Map<string, string>();
    for (const r of inventory) set.set(r.color, r.color_hex);
    return Array.from(set.entries()).map(([color, hex]) => ({ color, hex }));
  }, [inventory]);

  const sizeOrder = (s: string) => SIZES.indexOf(s as any);
  const rows = inventory
    .filter((r) => colorFilter === "all" || r.color === colorFilter)
    .sort((a, b) => sizeOrder(a.size) - sizeOrder(b.size) || a.color.localeCompare(b.color));

  const delMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("closing_gift_inventory").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Removed from inventory");
      qc.invalidateQueries({ queryKey: ["closing-gift-inventory-admin"] });
    },
    onError: (e: any) => toast.error(e?.message || "Could not delete"),
  });

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 border-b border-border bg-surface-2">
        <div className="flex items-center gap-2.5">
          <Label className="text-xs text-muted-foreground font-semibold">
            Color filter:
          </Label>
          <Select value={colorFilter} onValueChange={setColorFilter}>
            <SelectTrigger className="w-44 h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All colors ({colors.length})</SelectItem>
              {colors.map((c) => (
                <SelectItem key={c.color} value={c.color}>
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-border"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span>{c.color}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {canEdit && (
          <Button
            size="sm"
            onClick={() => setAdding(true)}
            className="bg-primary text-primary-foreground font-semibold hover:bg-primary-hover h-9"
          >
            <Plus className="h-4 w-4 mr-1.5" /> Add stock item
          </Button>
        )}
      </div>

      <Table>
        <TableHeader>
          <TableRow className="bg-surface-2 border-b border-border">
            <TableHead className="font-semibold text-xs text-muted-foreground pl-4">
              Size
            </TableHead>
            <TableHead className="font-semibold text-xs text-muted-foreground">
              Color &amp; swatch
            </TableHead>
            <TableHead className="font-semibold text-xs text-muted-foreground text-center">
              Available units
            </TableHead>
            <TableHead className="font-semibold text-xs text-muted-foreground text-right pr-4">
              Actions
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="divide-y divide-border">
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="text-center text-muted-foreground py-10">
                No inventory records found for this filter.
              </TableCell>
            </TableRow>
          )}
          {rows.map((r) => {
            const low = r.quantity_available <= LOW_STOCK;
            const isZero = r.quantity_available === 0;
            return (
              <TableRow key={r.id} className="hover:bg-surface-2 transition-colors">
                <TableCell className="font-semibold text-foreground pl-4">
                  <span className="inline-block px-2 py-0.5 rounded bg-surface-2 border border-border text-xs tabular-nums font-semibold">
                    {r.size}
                  </span>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-4 w-4 rounded-full border border-border shrink-0"
                      style={{ backgroundColor: r.color_hex }}
                    />
                    <div>
                      <span className="font-semibold text-foreground text-xs">{r.color}</span>
                      <span className="text-xs text-muted-foreground tabular-nums ml-2">
                        {r.color_hex}
                      </span>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-center tabular-nums">
                  <div className="inline-flex items-center gap-2">
                    <span
                      className={cn(
                        "font-semibold text-sm",
                        isZero
                          ? "text-danger"
                          : low
                            ? "text-warning"
                            : "text-success",
                      )}
                    >
                      {r.quantity_available}
                    </span>
                    {isZero ? (
                      <Badge className="bg-danger-subtle text-danger border-danger-line text-xs px-1.5 py-0">
                        Out of stock
                      </Badge>
                    ) : low ? (
                      <Badge className="bg-warning-subtle text-warning border-warning-line text-xs px-1.5 py-0 flex items-center gap-1">
                        <AlertTriangle className="h-2.5 w-2.5" /> Low
                      </Badge>
                    ) : (
                      <Badge className="bg-success-subtle text-success border-success-line text-xs px-1.5 py-0">
                        Healthy
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-right pr-4">
                  {canEdit ? (
                    <div className="flex justify-end gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditing(r)}
                        className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                        title="Edit stock"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          if (await confirmAction(`Delete ${r.size} / ${r.color}?`)) delMut.mutate(r.id);
                        }}
                        className="h-8 w-8 p-0 text-danger hover:text-danger hover:bg-danger-subtle"
                        title="Delete item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">View only</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {(adding || editing) && (
        <InventoryDialog
          row={editing}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
          onSaved={() => qc.invalidateQueries({ queryKey: ["closing-gift-inventory-admin"] })}
        />
      )}
    </div>
  );
}

function InventoryDialog({
  row,
  onClose,
  onSaved,
}: {
  row: InventoryRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [size, setSize] = useState(row?.size ?? "M");
  const [color, setColor] = useState(row?.color ?? "");
  const [hex, setHex] = useState(row?.color_hex ?? "#001F3F");
  const [qty, setQty] = useState<number>(row?.quantity_available ?? 0);
  const [busy, setBusy] = useState(false);

  async function handleSave() {
    if (!color.trim()) {
      toast.error("Color name is required");
      return;
    }
    if (!/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex)) {
      toast.error("Hex code must be formatted like #001F3F");
      return;
    }
    setBusy(true);
    try {
      if (row) {
        const { error } = await supabase
          .from("closing_gift_inventory")
          .update({
            color_hex: hex.trim(),
            quantity_available: Number(qty) || 0,
          })
          .eq("id", row.id);
        if (error) throw error;
      } else {
        const { data: existing, error: findErr } = await supabase
          .from("closing_gift_inventory")
          .select("id")
          .eq("size", size)
          .eq("color", color.trim())
          .maybeSingle();
        if (findErr) throw findErr;

        if (existing) {
          const { error } = await supabase
            .from("closing_gift_inventory")
            .update({
              color_hex: hex.trim(),
              quantity_available: Number(qty) || 0,
            })
            .eq("id", existing.id);
          if (error) throw error;
        } else {
          const { error } = await supabase.from("closing_gift_inventory").insert({
            size,
            color: color.trim(),
            color_hex: hex.trim(),
            quantity_available: Number(qty) || 0,
          });
          if (error) throw error;
        }
      }
      toast.success(row ? "Inventory updated" : "Inventory added");
      onSaved();
      onClose();
    } catch (e: any) {
      toast.error(e?.message || "Could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shirt className="h-5 w-5 text-muted-foreground" />
            {row ? "Edit inventory item" : "Add inventory item"}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div>
            <Label className="mb-1.5 block text-xs font-semibold">Size</Label>
            <Select value={size} onValueChange={setSize} disabled={!!row}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SIZES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="color" className="mb-1.5 block text-xs font-semibold">
              Color name
            </Label>
            <Input
              id="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              placeholder="e.g. Navy Blue"
              disabled={!!row}
             
            />
          </div>
          <div>
            <Label htmlFor="hex" className="mb-1.5 block text-xs font-semibold">
              Color hex code
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="hex"
                value={hex}
                onChange={(e) => setHex(e.target.value)}
                placeholder="#001F3F"
                className="tabular-nums"
              />
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#001F3F"}
                onChange={(e) => setHex(e.target.value)}
                className="h-9 w-12 rounded border border-border bg-surface-2 cursor-pointer p-0.5"
              />
            </div>
          </div>
          <div>
            <Label htmlFor="qty" className="mb-1.5 block text-xs font-semibold">
              Available units in stock
            </Label>
            <Input
              id="qty"
              type="number"
              min={0}
              value={qty}
              onChange={(e) => setQty(parseInt(e.target.value, 10) || 0)}
              className="tabular-nums"
            />
          </div>
        </div>
        <DialogFooter className="gap-2 sm:gap-0 pt-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={busy}
            className="bg-primary text-primary-foreground font-semibold hover:bg-primary-hover"
          >
            {busy ? "Saving…" : "Save item"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============== REQUESTS TAB ==============

function RequestsTab({ requests }: { requests: RequestRow[] }) {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "fulfilled" | "completed">(
    "pending",
  );
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    return requests.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesAgent = (r.agent_name ?? "").toLowerCase().includes(q);
        const matchesClient = `${r.client_first_name ?? ""} ${r.client_last_name ?? ""}`
          .toLowerCase()
          .includes(q);
        if (!matchesAgent && !matchesClient) return false;
      }
      return true;
    });
  }, [requests, statusFilter, search]);

  const markMut = useMutation({
    mutationFn: async (vars: { id: string; status: "fulfilled" | "completed" }) => {
      const { error } = await supabase
        .from("closing_gift_requests")
        .update({ status: vars.status })
        .eq("id", vars.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Request updated");
      qc.invalidateQueries({ queryKey: ["closing-gift-requests-admin"] });
    },
    onError: (e: any) => toast.error(e?.message || "Could not update"),
  });

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-3.5">
        <SegmentedControl
          label="Gift status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={(["pending", "fulfilled", "completed", "all"] as const).map((value) => ({
            value,
            label: value === "all" ? "All" : value[0].toUpperCase() + value.slice(1),
            count:
              value === "all"
                ? requests.length
                : requests.filter((r) => r.status === value).length,
          }))}
        />
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Agent or client"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      <Table>
        <TableHeader>
          <TableRow className="bg-surface-2 border-b border-border">
            <TableHead className="font-semibold text-xs text-muted-foreground pl-4">
              Agent
            </TableHead>
            <TableHead className="font-semibold text-xs text-muted-foreground">
              Client
            </TableHead>
            <TableHead className="font-semibold text-xs text-muted-foreground">
              Shirts
            </TableHead>
            <TableHead className="font-semibold text-xs text-muted-foreground">
              Status
            </TableHead>
            <TableHead className="font-semibold text-xs text-muted-foreground">
              Submitted
            </TableHead>
            <TableHead className="font-semibold text-xs text-muted-foreground text-right pr-4">
              Actions
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="divide-y divide-border">
          {filtered.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="text-center text-muted-foreground py-10">
                {search ? "No gifts match that name." : "Nothing here right now."}
              </TableCell>
            </TableRow>
          )}
          {filtered.map((r) => (
            <TableRow key={r.id} className="hover:bg-surface-2 transition-colors">
              <TableCell className="font-semibold text-foreground pl-4 text-xs">
                {r.agent_name}
              </TableCell>
              <TableCell className="text-xs font-medium text-foreground">
                {r.client_first_name} {r.client_last_name}
              </TableCell>
              <TableCell>
                <div className="flex flex-col gap-1.5 py-1">
                  {(r.shirts ?? []).map((s, i) => (
                    <div key={i} className="flex items-center gap-1.5 text-xs">
                      <span
                        className="h-3 w-3 rounded-full border border-border shrink-0"
                        style={{ backgroundColor: s.color_hex }}
                      />
                      <span className="tabular-nums font-semibold text-xs px-1 py-0.2 rounded bg-surface-2 border border-border">
                        {s.size}
                      </span>
                      <span className="text-muted-foreground text-xs">{s.color}</span>
                    </div>
                  ))}
                </div>
              </TableCell>
              <TableCell>
                <StatusBadge status={r.status} />
              </TableCell>
              <TableCell className="text-xs text-muted-foreground tabular-nums">
                {format(new Date(r.created_at), "MMM d, yyyy")}
              </TableCell>
              <TableCell className="text-right pr-4">
                <div className="flex justify-end gap-1.5">
                  {r.status === "pending" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs h-8 border-border hover:border-text-muted"
                      onClick={() => markMut.mutate({ id: r.id, status: "fulfilled" })}
                    >
                      Mark fulfilled
                    </Button>
                  )}
                  {r.status !== "completed" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      onClick={() => markMut.mutate({ id: r.id, status: "completed" })}
                    >
                      Mark completed
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function StatusBadge({ status }: { status: RequestRow["status"] }) {
  const cls =
    status === "completed"
      ? "bg-success-subtle text-success border-success-line"
      : status === "fulfilled"
        ? "bg-info-subtle text-info border-info-line"
        : "bg-warning-subtle text-warning border-warning-line";
  return (
    <span
      className={
        "inline-block rounded-md border px-2 py-0.5 text-xs font-medium first-letter:uppercase " + cls
      }
    >
      {status}
    </span>
  );
}

// satisfy unused import (redirect)
void redirect;
