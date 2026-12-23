import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CalendarDays,
  MapPin,
  Clock,
  Users,
  UserCheck,
  Star,
  Download,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Search,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Plus,
  Loader2,
  Calendar as CalendarIcon,
  Info,
  UserPlus,
} from "lucide-react";
import {
  format,
  parseISO,
  isBefore,
  startOfToday,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameDay,
  addMonths,
  subMonths,
} from "date-fns";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type {
  SpecialEvent,
  SpecialEventGroup,
  SpecialEventSignup,
  SpecialEventCommittee,
  SpecialEventType,
} from "@/lib/special-events";
import {
  SPECIAL_EVENT_TYPE_LABELS,
  SPECIAL_EVENT_TYPE_BADGES,
  formatEventDateTime,
  buildGoogleCalendarUrl,
  downloadIcsFile,
} from "@/lib/special-events";
import {
  listPublicSpecialEvents,
  rsvpPublicSpecialEvent,
  cancelPublicSpecialEventRsvp,
  togglePublicSpecialEventCommittee,
  createPublicSpecialEventGroup,
} from "@/lib/toolbox-public.functions";
import { confirmAction } from "@/components/confirm-action";

const AGENT_NAME_KEY = "msreg-agent-name";
const AGENT_EMAIL_KEY = "msreg-agent-email";

export function SpecialEventsAgentView({ token }: { token: string }) {
  const qc = useQueryClient();
  const fetchEvents = useServerFn(listPublicSpecialEvents);
  const rsvpFn = useServerFn(rsvpPublicSpecialEvent);
  const cancelRsvpFn = useServerFn(cancelPublicSpecialEventRsvp);
  const toggleCommitteeFn = useServerFn(togglePublicSpecialEventCommittee);
  const createGroupFn = useServerFn(createPublicSpecialEventGroup);

  // Filter state
  const [activeTimeFilter, setActiveTimeFilter] = useState<"upcoming" | "past">("upcoming");
  const [selectedType, setSelectedType] = useState<"all" | SpecialEventType>("all");
  const [viewMode, setViewMode] = useState<"cards" | "calendar">("cards");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentMonth, setCurrentMonth] = useState(new Date());

  // Agent profile state (stored in localStorage for fast repeated RSVPs)
  const [agentName, setAgentName] = useState("");
  const [agentEmail, setAgentEmail] = useState("");
  const [isEditingAgentProfile, setIsEditingAgentProfile] = useState(false);

  useEffect(() => {
    try {
      const savedName = localStorage.getItem(AGENT_NAME_KEY) || "";
      const savedEmail = localStorage.getItem(AGENT_EMAIL_KEY) || "";
      if (savedName) setAgentName(savedName);
      if (savedEmail) setAgentEmail(savedEmail);
    } catch {}
  }, []);

  const saveAgentProfile = (name: string, email: string) => {
    try {
      localStorage.setItem(AGENT_NAME_KEY, name.trim());
      localStorage.setItem(AGENT_EMAIL_KEY, email.trim().toLowerCase());
    } catch {}
    setAgentName(name.trim());
    setAgentEmail(email.trim().toLowerCase());
  };

  // Dialog state
  const [rsvpEvent, setRsvpEvent] = useState<SpecialEvent | null>(null);
  const [committeeEvent, setCommitteeEvent] = useState<SpecialEvent | null>(null);
  const [detailsEvent, setDetailsEvent] = useState<SpecialEvent | null>(null);

  // RSVP Form state
  const [rsvpName, setRsvpName] = useState("");
  const [rsvpEmail, setRsvpEmail] = useState("");
  const [rsvpGroupId, setRsvpGroupId] = useState<string>("");
  const [rsvpNotes, setRsvpNotes] = useState("");
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");

  // Committee Form state
  const [comName, setComName] = useState("");
  const [comEmail, setComEmail] = useState("");
  const [comNotes, setComNotes] = useState("");

  // Queries
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["public-special-events", token],
    queryFn: () => fetchEvents({ data: { token } }),
  });

  const events = (data?.events ?? []) as SpecialEvent[];
  const groups = (data?.groups ?? []) as SpecialEventGroup[];
  const signups = (data?.signups ?? []) as SpecialEventSignup[];
  const committee = (data?.committee ?? []) as SpecialEventCommittee[];

  const today = startOfToday();

  // Filtered Events
  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      const evDate = parseISO(ev.event_date);
      const isPast = isBefore(evDate, today);

      if (activeTimeFilter === "upcoming" && isPast) return false;
      if (activeTimeFilter === "past" && !isPast) return false;

      if (selectedType !== "all" && ev.event_type !== selectedType) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = ev.title.toLowerCase().includes(q);
        const matchDesc = (ev.description || "").toLowerCase().includes(q);
        const matchLoc = (ev.location || "").toLowerCase().includes(q);
        if (!matchTitle && !matchDesc && !matchLoc) return false;
      }

      return true;
    });
  }, [events, activeTimeFilter, selectedType, searchQuery, today]);

  // Mutations
  const rsvpMutation = useMutation({
    mutationFn: async (payload: {
      eventId: string;
      agentName: string;
      agentEmail: string;
      groupId?: string | null;
      notes?: string | null;
    }) => {
      return await rsvpFn({
        data: {
          token,
          ...payload,
        },
      });
    },
    onSuccess: (res, vars) => {
      saveAgentProfile(vars.agentName, vars.agentEmail);
      qc.invalidateQueries({ queryKey: ["public-special-events", token] });
      if (res.status === "waitlist") {
        toast.info("You've been added to the Waitlist! We'll notify you if a spot opens up.");
      } else {
        toast.success("RSVP Confirmed! See you there.");
      }
      setRsvpEvent(null);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to RSVP");
    },
  });

  const cancelRsvpMutation = useMutation({
    mutationFn: async ({ eventId, email }: { eventId: string; email: string }) => {
      return await cancelRsvpFn({
        data: { token, eventId, agentEmail: email },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["public-special-events", token] });
      toast.success("RSVP cancelled.");
      setRsvpEvent(null);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Could not cancel RSVP");
    },
  });

  const committeeMutation = useMutation({
    mutationFn: async (payload: {
      eventId: string;
      agentName: string;
      agentEmail: string;
      isJoining: boolean;
      notes?: string | null;
    }) => {
      return await toggleCommitteeFn({
        data: { token, ...payload },
      });
    },
    onSuccess: (res, vars) => {
      saveAgentProfile(vars.agentName, vars.agentEmail);
      qc.invalidateQueries({ queryKey: ["public-special-events", token] });
      if (vars.isJoining) {
        toast.success("Thank you for volunteering for the event committee!");
      } else {
        toast.info("Removed from committee roster.");
      }
      setCommitteeEvent(null);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Could not update committee status");
    },
  });

  const createGroupMutation = useMutation({
    mutationFn: async ({ eventId, name }: { eventId: string; name: string }) => {
      return await createGroupFn({ data: { token, eventId, name } });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["public-special-events", token] });
      if (res?.group?.id) {
        setRsvpGroupId(res.group.id);
      }
      setIsCreatingGroup(false);
      setNewGroupName("");
      toast.success("Team/group created!");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Could not create team");
    },
  });

  const openRsvpModal = (event: SpecialEvent) => {
    setRsvpEvent(event);
    setRsvpName(agentName || "");
    setRsvpEmail(agentEmail || "");
    setRsvpNotes("");
    setIsCreatingGroup(false);
    setNewGroupName("");

    // Check if user already signed up with a group
    const mySignup = signups.find(
      (s) => s.event_id === event.id && (s.agent_email ?? "").toLowerCase() === (agentEmail || "").toLowerCase(),
    );
    if (mySignup) {
      setRsvpGroupId(mySignup.group_id || "");
      setRsvpNotes(mySignup.notes || "");
      if (mySignup.agent_name) setRsvpName(mySignup.agent_name);
    } else {
      setRsvpGroupId("");
    }
  };

  const openCommitteeModal = (event: SpecialEvent) => {
    setCommitteeEvent(event);
    setComName(agentName || "");
    setComEmail(agentEmail || "");
    const myCom = committee.find(
      (c) => c.event_id === event.id && (c.agent_email ?? "").toLowerCase() === (agentEmail || "").toLowerCase(),
    );
    setComNotes(myCom?.notes || "");
    if (myCom?.agent_name) setComName(myCom.agent_name);
  };

  if (isLoading) {
    return (
      <div className="py-16 text-center text-muted-foreground flex flex-col items-center gap-3">
        <Loader2 className="h-7 w-7 animate-spin text-accent" />
        <p className="text-sm">Loading upcoming events…</p>
      </div>
    );
  }

  if (isError) {
    return (
      <Card className="p-8 text-center border-dashed">
        <AlertCircle className="h-8 w-8 text-danger mx-auto mb-2" />
        <p className="text-sm font-medium">Could not load special events.</p>
        <Button onClick={() => refetch()} variant="outline" size="sm" className="mt-3">
          Try again
        </Button>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Agent Quick Profile Bar */}
      <div className="rounded-lg border border-border bg-card p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-full bg-surface-2 text-muted-foreground flex items-center justify-center font-semibold text-sm shrink-0">
            {agentName ? agentName.charAt(0).toUpperCase() : <Users className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <div className="text-xs text-muted-foreground">RSVPing as:</div>
            <div className="text-sm font-semibold truncate text-foreground">
              {agentName ? agentName : "Agent name not set"}{" "}
              <span className="text-xs text-accent font-normal">
                {agentEmail ? `(${agentEmail})` : "— Enter your details when RSVPing"}
              </span>
            </div>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsEditingAgentProfile(!isEditingAgentProfile)}
          className="text-xs text-accent hover:text-accent h-8 self-end sm:self-center"
        >
          {isEditingAgentProfile ? "Done" : "Update profile info"}
        </Button>
      </div>

      {isEditingAgentProfile && (
        <Card className="p-4 border-border bg-card space-y-3 animate-in fade-in slide-in-from-top-2">
          <h3 className="text-xs font-semibold text-accent">
            Saved agent info for fast sign-ups
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-muted-foreground">Your full name</label>
              <Input
                value={agentName}
                onChange={(e) => setAgentName(e.target.value)}
                placeholder="e.g. Jane Doe"
                className="h-9 text-sm mt-1"
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Your agent email</label>
              <Input
                type="email"
                value={agentEmail}
                onChange={(e) => setAgentEmail(e.target.value)}
                placeholder="e.g. jane@mattsmithrealestategroup.com"
                className="h-9 text-sm mt-1"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button
              size="sm"
              className="bg-primary text-primary-foreground hover:bg-primary-hover text-xs font-semibold h-8"
              onClick={() => {
                saveAgentProfile(agentName, agentEmail);
                setIsEditingAgentProfile(false);
                toast.success("Profile details saved");
              }}
            >
              Save & close
            </Button>
          </div>
        </Card>
      )}

      {/* Controls & Search */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search upcoming events by title, description, or location..."
              className="pl-9 h-11 text-base"
            />
          </div>

          <div className="flex items-center gap-1.5 self-end sm:self-auto bg-card border border-border rounded-lg p-1">
            <Button
              size="sm"
              variant={viewMode === "cards" ? "secondary" : "ghost"}
              onClick={() => setViewMode("cards")}
              className="text-xs h-8 px-3"
            >
              <Sparkles className="h-3.5 w-3.5 mr-1" /> Cards
            </Button>
            <Button
              size="sm"
              variant={viewMode === "calendar" ? "secondary" : "ghost"}
              onClick={() => setViewMode("calendar")}
              className="text-xs h-8 px-3"
            >
              <CalendarDays className="h-3.5 w-3.5 mr-1" /> Calendar
            </Button>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
            <Button
              size="sm"
              variant={selectedType === "all" ? "default" : "outline"}
              onClick={() => setSelectedType("all")}
              className={cn("text-xs h-8 rounded-md px-3", selectedType === "all" && "bg-primary text-primary-foreground font-semibold hover:bg-primary-hover")}
            >
              All types
            </Button>
            <Button
              size="sm"
              variant={selectedType === "internal" ? "default" : "outline"}
              onClick={() => setSelectedType("internal")}
              className={cn("text-xs h-8 rounded-md px-3", selectedType === "internal" && "bg-primary text-primary-foreground font-semibold hover:bg-primary-hover")}
            >
              Internal MSREG
            </Button>
            <Button
              size="sm"
              variant={selectedType === "community" ? "default" : "outline"}
              onClick={() => setSelectedType("community")}
              className={cn("text-xs h-8 rounded-md px-3", selectedType === "community" && "bg-success text-on-status font-semibold hover:bg-success")}
            >
              Community
            </Button>
            <Button
              size="sm"
              variant={selectedType === "sponsorship" ? "default" : "outline"}
              onClick={() => setSelectedType("sponsorship")}
              className={cn("text-xs h-8 rounded-md px-3", selectedType === "sponsorship" && "bg-plum text-on-status font-semibold hover:bg-plum")}
            >
              Sponsorships
            </Button>
          </div>

          <div className="flex items-center gap-1 bg-muted p-0.5 rounded-lg border border-border">
            <Button
              size="sm"
              variant={activeTimeFilter === "upcoming" ? "secondary" : "ghost"}
              onClick={() => setActiveTimeFilter("upcoming")}
              className="text-xs h-7 px-2.5"
            >
              Upcoming
            </Button>
            <Button
              size="sm"
              variant={activeTimeFilter === "past" ? "secondary" : "ghost"}
              onClick={() => setActiveTimeFilter("past")}
              className="text-xs h-7 px-2.5 text-muted-foreground"
            >
              Past
            </Button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {viewMode === "cards" ? (
        filteredEvents.length === 0 ? (
          <Card className="p-12 text-center text-sm text-muted-foreground border-dashed">
            <CalendarIcon className="h-10 w-10 text-muted-foreground mx-auto mb-2 opacity-60" />
            <p className="font-medium text-base text-foreground">
              {searchQuery ? "No events match your search." : activeTimeFilter === "upcoming" ? "No upcoming special events right now." : "No past events found."}
            </p>
            <p className="text-xs mt-1 text-muted-foreground">
              {searchQuery ? "Try searching for a different keyword or clearing filters." : "Check back soon for upcoming team gatherings, community events, and sponsorships!"}
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredEvents.map((event) => {
              const eventSignups = signups.filter((s) => s.event_id === event.id && s.status !== "cancelled");
              const confirmedSignups = eventSignups.filter((s) => s.status === "confirmed");
              const waitlistSignups = eventSignups.filter((s) => s.status === "waitlist");
              const eventGroups = groups.filter((g) => g.event_id === event.id);
              const eventCommittee = committee.filter((c) => c.event_id === event.id);

              const mySignup = agentEmail
                ? eventSignups.find((s) => (s.agent_email ?? "").toLowerCase() === agentEmail.toLowerCase())
                : null;
              const myCommittee = agentEmail
                ? eventCommittee.find((c) => (c.agent_email ?? "").toLowerCase() === agentEmail.toLowerCase())
                : null;

              // Capacity calculations
              let capacityBadge: React.ReactNode = null;
              let isFull = false;

              if (event.capacity_mode === "simple" && event.max_capacity) {
                const remaining = Math.max(0, event.max_capacity - confirmedSignups.length);
                isFull = remaining === 0;
                const percent = Math.min(100, Math.round((confirmedSignups.length / event.max_capacity) * 100));

                capacityBadge = (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className={cn("font-medium", isFull ? "text-warning" : "text-success")}>
                        {isFull ? (event.enable_waitlist ? "Full (Waitlist Open)" : "Full Capacity") : `${remaining} of ${event.max_capacity} spots left`}
                      </span>
                      <span className="text-muted-foreground tabular-nums">{confirmedSignups.length}/{event.max_capacity}</span>
                    </div>
                    <Progress value={percent} className="h-1.5 bg-muted" />
                  </div>
                );
              } else if (event.capacity_mode === "group") {
                const maxPerGroup = event.max_per_group || 4;
                const totalTeamSpots = eventGroups.length * maxPerGroup;
                capacityBadge = (
                  <div className="text-xs text-muted-foreground flex items-center justify-between">
                    <span className="text-accent font-medium">
                      {eventGroups.length} Teams registered
                    </span>
                    <span>{confirmedSignups.length} Players ({maxPerGroup}/team)</span>
                  </div>
                );
              }

              return (
                <Card
                  key={event.id}
                  className={cn(
                    "overflow-hidden border border-border bg-card flex flex-col justify-between hover:border-text-muted transition-colors duration-200",
                    mySignup && "ring-1 ring-accent border-border",
                  )}
                >
                  <div>
                    {/* Cover or Header Banner */}
                    <div className="relative aspect-[21/9] sm:aspect-[2.4/1] bg-muted overflow-hidden">
                      {event.cover_image_url ? (
                        <img
                          src={event.cover_image_url}
                          alt={event.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-surface-1 flex items-center justify-center p-4 text-center">
                          <Sparkles className="h-10 w-10 text-muted-foreground" />
                        </div>
                      )}

                      {/* Top Badges */}
                      <div className="absolute top-3 left-3 flex items-center gap-2 flex-wrap z-10">
                        <Badge className={cn("border font-medium text-xs", SPECIAL_EVENT_TYPE_BADGES[event.event_type])}>
                          {SPECIAL_EVENT_TYPE_LABELS[event.event_type]}
                        </Badge>
                        {mySignup && (
                          <Badge className="bg-primary text-primary-foreground border-accent font-semibold text-xs flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5" /> You're RSVP'd
                          </Badge>
                        )}
                        {myCommittee && (
                          <Badge className="bg-plum-subtle text-plum border-plum-line text-xs flex items-center gap-1">
                            <Star className="h-3 w-3 fill-plum" /> On committee
                          </Badge>
                        )}
                      </div>

                      {/* Date Badge in Corner */}
                      <div className="absolute bottom-3 right-3 bg-black/80 rounded-lg px-2.5 py-1 text-right border border-border">
                        <div className="text-xs font-semibold text-accent">
                          {format(parseISO(event.event_date), "MMM")}
                        </div>
                        <div className="text-base font-semibold leading-none text-foreground">
                          {format(parseISO(event.event_date), "d")}
                        </div>
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-5 space-y-4">
                      <div>
                        <h2 className="text-lg font-semibold text-foreground leading-tight hover:text-accent transition-colors">
                          {event.title}
                        </h2>
                        <div className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                          <div className="flex items-center gap-2">
                            <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                            <span>{formatEventDateTime(event.event_date, event.start_time, event.end_time)}</span>
                          </div>
                          {event.location && (
                            <div className="flex items-center gap-2">
                              <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span className="truncate">{event.location}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {event.description && (
                        <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed whitespace-pre-wrap">
                          {event.description}
                        </p>
                      )}

                      {/* Capacity / Team Status */}
                      {capacityBadge && (
                        <div className="pt-2">
                          {capacityBadge}
                        </div>
                      )}

                      {/* Team / Group Breakdown Preview */}
                      {event.capacity_mode === "group" && eventGroups.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-accent flex items-center gap-1">
                            <Users className="h-3 w-3" /> Teams
                          </div>
                          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                            {eventGroups.map((g) => {
                              const groupCount = confirmedSignups.filter((s) => s.group_id === g.id).length;
                              const maxPer = event.max_per_group || 4;
                              const isGroupFull = groupCount >= maxPer;
                              const isMyGroup = mySignup?.group_id === g.id;

                              return (
                                <Badge
                                  key={g.id}
                                  variant="outline"
                                  className={cn(
                                    "text-xs py-0.5 px-2 border",
                                    isMyGroup ? "border-accent bg-accent-subtle text-accent font-semibold" : isGroupFull ? "bg-surface-2 text-muted-foreground border-border" : "bg-card border-border text-foreground",
                                  )}
                                >
                                  {g.name} ({groupCount}/{maxPer}) {isMyGroup ? "★" : ""}
                                </Badge>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Committee Info */}
                      {event.allows_committee && (
                        <div className="flex items-center justify-between text-xs bg-plum-subtle rounded-lg p-2.5">
                          <div className="flex items-center gap-2">
                            <Star className="h-4 w-4 text-muted-foreground shrink-0" />
                            <span className="text-xs text-plum">
                              Event committee: <strong>{eventCommittee.length}</strong> volunteers
                            </span>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openCommitteeModal(event)}
                            className="text-xs text-plum hover:text-plum h-6 px-2 hover:bg-plum-subtle"
                          >
                            {myCommittee ? "Manage" : "Volunteer"}
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="p-4 pt-0 border-t border-border mt-3 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1">
                      {/* Calendar Export Dropdown */}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="sm" className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground">
                            <CalendarIcon className="h-3.5 w-3.5 mr-1" /> Add to cal
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-48 bg-card border-border">
                          <DropdownMenuItem asChild>
                            <a
                              href={buildGoogleCalendarUrl(event)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-2 cursor-pointer text-xs"
                            >
                              <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" /> Google calendar
                            </a>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => downloadIcsFile(event)}
                            className="flex items-center gap-2 cursor-pointer text-xs"
                          >
                            <Download className="h-3.5 w-3.5 text-muted-foreground" /> Apple / Outlook (.ics)
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>

                      {/* View Details Button */}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDetailsEvent(event)}
                        className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground"
                      >
                        <Info className="h-3.5 w-3.5 mr-1" /> Details
                      </Button>
                    </div>

                    {/* Primary RSVP Action */}
                    {event.requires_rsvp && (
                      <Button
                        onClick={() => openRsvpModal(event)}
                        size="sm"
                        className={cn(
                          "h-9 px-4 text-xs font-semibold transition-colors",
                          mySignup
                            ? "bg-secondary text-secondary-foreground hover:bg-surface-3"
                            : isFull && !event.enable_waitlist
                            ? "bg-surface-2 text-muted-foreground cursor-not-allowed"
                            : "bg-primary text-primary-foreground hover:bg-primary-hover",
                        )}
                        disabled={isFull && !event.enable_waitlist && !mySignup}
                      >
                        {mySignup ? (
                          <>
                            <UserCheck className="h-3.5 w-3.5 mr-1" /> Manage RSVP
                          </>
                        ) : isFull && event.enable_waitlist ? (
                          <>
                            <Users className="h-3.5 w-3.5 mr-1" /> Join waitlist
                          </>
                        ) : isFull ? (
                          "Event Full"
                        ) : (
                          <>
                            <UserPlus className="h-3.5 w-3.5 mr-1" /> RSVP now
                          </>
                        )}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : (
        /* Calendar Monthly View */
        <Card className="p-4 sm:p-6 border-border bg-card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-foreground">
              {format(currentMonth, "MMMM yyyy")}
            </h2>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                onClick={() => setCurrentMonth((m) => subMonths(m, 1))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => setCurrentMonth(new Date())}
              >
                Today
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                onClick={() => setCurrentMonth((m) => addMonths(m, 1))}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-muted-foreground pb-2">
            <div>Sun</div>
            <div>Mon</div>
            <div>Tue</div>
            <div>Wed</div>
            <div>Thu</div>
            <div>Fri</div>
            <div>Sat</div>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {eachDayOfInterval({
              start: startOfMonth(currentMonth),
              end: endOfMonth(currentMonth),
            }).map((day, idx) => {
              const dayEvents = events.filter((ev) => isSameDay(parseISO(ev.event_date), day));
              const isToday = isSameDay(day, new Date());
              const dayColStart = idx === 0 ? day.getDay() + 1 : undefined;

              return (
                <div
                  key={day.toISOString()}
                  style={dayColStart ? { gridColumnStart: dayColStart } : undefined}
                  className={cn(
                    "min-h-[85px] sm:min-h-[110px] p-1.5 rounded-lg border border-border bg-card flex flex-col justify-between transition-colors",
                    isToday && "ring-1 ring-accent bg-accent-subtle",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className={cn("text-xs font-semibold", isToday ? "text-accent" : "text-muted-foreground")}>
                      {format(day, "d")}
                    </span>
                    {dayEvents.length > 0 && (
                      <span className="h-2 w-2 rounded-full bg-primary" />
                    )}
                  </div>

                  <div className="space-y-1 mt-1 flex-1 overflow-y-auto max-h-20">
                    {dayEvents.map((ev) => (
                      <button
                        key={ev.id}
                        onClick={() => setDetailsEvent(ev)}
                        className={cn(
                          "w-full text-left text-xs font-medium p-1 rounded border truncate block",
                          ev.event_type === "internal"
                            ? "bg-surface-2 text-text-secondary border-border hover:bg-surface-2"
                            : ev.event_type === "community"
                            ? "bg-success-subtle text-success border-success-line hover:bg-success-subtle"
                            : "bg-plum-subtle text-plum border-plum-line hover:bg-plum-subtle",
                        )}
                      >
                        {ev.title}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* RSVP Dialog */}
      <Dialog open={!!rsvpEvent} onOpenChange={(open) => !open && setRsvpEvent(null)}>
        <DialogContent className="max-w-lg bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold text-foreground">
              RSVP for {rsvpEvent?.title}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {rsvpEvent && formatEventDateTime(rsvpEvent.event_date, rsvpEvent.start_time, rsvpEvent.end_time)}
            </DialogDescription>
          </DialogHeader>

          {rsvpEvent && (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    Your name <span className="text-danger">*</span>
                  </label>
                  <Input
                    value={rsvpName}
                    onChange={(e) => setRsvpName(e.target.value)}
                    placeholder="Jane Doe"
                    className="h-10 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    Your agent email <span className="text-danger">*</span>
                  </label>
                  <Input
                    type="email"
                    value={rsvpEmail}
                    onChange={(e) => setRsvpEmail(e.target.value)}
                    placeholder="jane@mattsmithrealestategroup.com"
                    className="h-10 text-sm"
                  />
                </div>
              </div>

              {/* Group / Team Selection */}
              {rsvpEvent.capacity_mode === "group" && (
                <div className="space-y-3 rounded-lg border border-border bg-card p-3.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-accent">Select team / group</div>
                      <div className="text-xs text-muted-foreground">
                        Max {rsvpEvent.max_per_group || 4} people per team
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setIsCreatingGroup(!isCreatingGroup)}
                      className="text-xs h-7 border-border hover:bg-surface-2"
                    >
                      <Plus className="h-3 w-3 mr-1" /> Create new team
                    </Button>
                  </div>

                  {isCreatingGroup && (
                    <div className="flex items-center gap-2 pt-1 animate-in fade-in">
                      <Input
                        value={newGroupName}
                        onChange={(e) => setNewGroupName(e.target.value)}
                        placeholder="Team Name (e.g. Golf Squad A)"
                        className="h-9 text-xs"
                      />
                      <Button
                        size="sm"
                        onClick={() => {
                          if (!newGroupName.trim()) return toast.error("Enter a team name");
                          createGroupMutation.mutate({ eventId: rsvpEvent.id, name: newGroupName.trim() });
                        }}
                        disabled={createGroupMutation.isPending}
                        className="bg-primary text-primary-foreground hover:bg-primary-hover text-xs h-9 font-semibold"
                      >
                        {createGroupMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Add"}
                      </Button>
                    </div>
                  )}

                  <div className="space-y-1.5 max-h-40 overflow-y-auto pt-1">
                    {groups.filter((g) => g.event_id === rsvpEvent.id).length === 0 ? (
                      <p className="text-xs text-muted-foreground">No teams created yet. Click "Create New Team" above to start one!</p>
                    ) : (
                      groups
                        .filter((g) => g.event_id === rsvpEvent.id)
                        .map((grp) => {
                          const groupMembers = signups.filter((s) => s.group_id === grp.id && s.status !== "cancelled");
                          const maxPer = rsvpEvent.max_per_group || 4;
                          const isFull = groupMembers.length >= maxPer && rsvpGroupId !== grp.id;
                          const isSelected = rsvpGroupId === grp.id;

                          return (
                            <button
                              key={grp.id}
                              type="button"
                              disabled={isFull}
                              onClick={() => setRsvpGroupId(grp.id)}
                              className={cn(
                                "w-full flex items-center justify-between p-2.5 rounded-lg border text-left text-xs transition-colors",
                                isSelected
                                  ? "border-accent bg-accent-subtle text-accent font-semibold"
                                  : isFull
                                  ? "opacity-50 border-border bg-muted cursor-not-allowed"
                                  : "border-border bg-card hover:border-text-muted",
                              )}
                            >
                              <div className="flex items-center gap-2">
                                <div className={cn("h-3.5 w-3.5 rounded-full border flex items-center justify-center", isSelected ? "border-accent bg-primary text-primary-foreground" : "border-muted-foreground")}>
                                  {isSelected && <div className="h-1.5 w-1.5 rounded-full bg-surface-1" />}
                                </div>
                                <span>{grp.name}</span>
                              </div>
                              <span className={cn("text-xs", isFull ? "text-danger font-medium" : "text-muted-foreground")}>
                                {groupMembers.length} / {maxPer} {isFull ? "(Full)" : "spots"}
                              </span>
                            </button>
                          );
                        })
                    )}
                  </div>
                </div>
              )}

              {/* Notes */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Notes / comments (optional)</label>
                <Textarea
                  value={rsvpNotes}
                  onChange={(e) => setRsvpNotes(e.target.value)}
                  placeholder="Dietary requirements, questions, or golf handicap..."
                  className="text-xs h-20"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            {rsvpEvent && signups.some((s) => s.event_id === rsvpEvent.id && (s.agent_email ?? "").toLowerCase() === (agentEmail || "").toLowerCase()) && (
              <Button
                variant="destructive"
                size="sm"
                onClick={async () => {
                  if (await confirmAction("Cancel your RSVP for this event?")) {
                    cancelRsvpMutation.mutate({ eventId: rsvpEvent.id, email: rsvpEmail || agentEmail });
                  }
                }}
                disabled={cancelRsvpMutation.isPending}
                className="text-xs mr-auto"
              >
                {cancelRsvpMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Cancel my RSVP"}
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={() => setRsvpEvent(null)}
              className="text-xs"
            >
              Close
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (!rsvpName.trim()) return toast.error("Please enter your name");
                if (!rsvpEmail.trim() || !rsvpEmail.includes("@")) return toast.error("Please enter a valid email");
                if (rsvpEvent?.capacity_mode === "group" && !rsvpGroupId) {
                  return toast.error("Please select or create a team");
                }

                rsvpMutation.mutate({
                  eventId: rsvpEvent!.id,
                  agentName: rsvpName.trim(),
                  agentEmail: rsvpEmail.trim().toLowerCase(),
                  groupId: rsvpGroupId || null,
                  notes: rsvpNotes.trim() || null,
                });
              }}
              disabled={rsvpMutation.isPending}
              className="bg-primary text-primary-foreground hover:bg-primary-hover text-xs font-semibold"
            >
              {rsvpMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <CheckCircle2 className="h-3.5 w-3.5 mr-1" />}
              Confirm RSVP
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Committee Volunteering Dialog */}
      <Dialog open={!!committeeEvent} onOpenChange={(open) => !open && setCommitteeEvent(null)}>
        <DialogContent className="max-w-md bg-card border-plum-line">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold text-foreground flex items-center gap-2">
              <Star className="h-5 w-5 text-muted-foreground fill-plum" />
              Join committee: {committeeEvent?.title}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Event committee volunteering is always open and uncapped. Help plan, organize, and execute MSREG events!
            </DialogDescription>
          </DialogHeader>

          {committeeEvent && (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Your name</label>
                  <Input
                    value={comName}
                    onChange={(e) => setComName(e.target.value)}
                    placeholder="Jane Doe"
                    className="h-10 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Your email</label>
                  <Input
                    type="email"
                    value={comEmail}
                    onChange={(e) => setComEmail(e.target.value)}
                    placeholder="jane@mattsmithrealestategroup.com"
                    className="h-10 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Volunteer Notes (e.g. how you'd like to help)
                </label>
                <Textarea
                  value={comNotes}
                  onChange={(e) => setComNotes(e.target.value)}
                  placeholder="e.g. Can help coordinate check-in, bring equipment, assist with setup..."
                  className="text-xs h-20"
                />
              </div>

              {/* Existing Committee Volunteers */}
              <div className="rounded-lg bg-plum-subtle p-3 space-y-2">
                <div className="text-xs font-semibold text-plum">
                  Current committee volunteers ({committee.filter((c) => c.event_id === committeeEvent.id).length})
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {committee.filter((c) => c.event_id === committeeEvent.id).map((c) => (
                    <Badge key={c.id} variant="outline" className="text-xs bg-plum-subtle border-plum-line text-plum">
                      {c.agent_name || c.agent_email || "Volunteer"}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            {committeeEvent && committee.some((c) => c.event_id === committeeEvent.id && (c.agent_email ?? "").toLowerCase() === (agentEmail || "").toLowerCase()) && (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  committeeMutation.mutate({
                    eventId: committeeEvent.id,
                    agentName: comName,
                    agentEmail: comEmail || agentEmail,
                    isJoining: false,
                  });
                }}
                disabled={committeeMutation.isPending}
                className="text-xs mr-auto"
              >
                Leave committee
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={() => setCommitteeEvent(null)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (!comName.trim()) return toast.error("Please enter your name");
                if (!comEmail.trim()) return toast.error("Please enter your email");
                committeeMutation.mutate({
                  eventId: committeeEvent!.id,
                  agentName: comName.trim(),
                  agentEmail: comEmail.trim().toLowerCase(),
                  isJoining: true,
                  notes: comNotes.trim() || null,
                });
              }}
              disabled={committeeMutation.isPending}
              className="bg-plum hover:bg-plum text-on-status text-xs font-semibold"
            >
              {committeeMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Star className="h-3.5 w-3.5 mr-1 fill-white" />}
              Join committee
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Event Details Modal */}
      <Dialog open={!!detailsEvent} onOpenChange={(open) => !open && setDetailsEvent(null)}>
        <DialogContent className="max-w-xl bg-card border-border">
          <DialogHeader>
            <div className="flex items-center gap-2 mb-1">
              <Badge className={cn("border font-medium text-xs", detailsEvent && SPECIAL_EVENT_TYPE_BADGES[detailsEvent.event_type])}>
                {detailsEvent && SPECIAL_EVENT_TYPE_LABELS[detailsEvent.event_type]}
              </Badge>
            </div>
            <DialogTitle className="text-xl font-semibold text-foreground">
              {detailsEvent?.title}
            </DialogTitle>
          </DialogHeader>

          {detailsEvent && (
            <div className="space-y-4 pt-2 max-h-[70vh] overflow-y-auto pr-1">
              {detailsEvent.cover_image_url && (
                <div className="rounded-lg overflow-hidden aspect-video bg-muted">
                  <img src={detailsEvent.cover_image_url} alt="" className="w-full h-full object-cover" />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-muted p-3 rounded-lg border border-border text-xs">
                <div>
                  <div className="text-muted-foreground">Date & time</div>
                  <div className="font-semibold text-foreground mt-0.5">
                    {formatEventDateTime(detailsEvent.event_date, detailsEvent.start_time, detailsEvent.end_time)}
                  </div>
                </div>
                {detailsEvent.location && (
                  <div>
                    <div className="text-muted-foreground">Location</div>
                    <div className="font-semibold text-foreground mt-0.5">{detailsEvent.location}</div>
                  </div>
                )}
              </div>

              {detailsEvent.description && (
                <div>
                  <h4 className="text-xs font-semibold text-accent mb-1">About this event</h4>
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
                    {detailsEvent.description}
                  </p>
                </div>
              )}

              {/* Attendees Roster */}
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-accent">
                    Confirmed attendees ({signups.filter((s) => s.event_id === detailsEvent.id && s.status === "confirmed").length})
                  </h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                  {signups
                    .filter((s) => s.event_id === detailsEvent.id && s.status === "confirmed")
                    .map((s) => {
                      const group = groups.find((g) => g.id === s.group_id);
                      return (
                        <div key={s.id} className="p-2 rounded bg-card border border-border text-xs flex items-center justify-between">
                          <span className="font-medium truncate">{s.agent_name || s.agent_email || "Agent"}</span>
                          {group && <Badge variant="outline" className="text-xs">{group.name}</Badge>}
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            {detailsEvent && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => downloadIcsFile(detailsEvent)}
                  className="text-xs"
                >
                  <Download className="h-3.5 w-3.5 mr-1" /> .ICS Calendar
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setDetailsEvent(null);
                    openRsvpModal(detailsEvent);
                  }}
                  className="bg-primary text-primary-foreground hover:bg-primary-hover text-xs font-semibold"
                >
                  RSVP for event
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
