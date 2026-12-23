import { useMemo } from "react";
import { useAuth } from "@/hooks/use-auth";
import type { NavAccess } from "@/lib/navigation";

const EXPERIMENT_EMAILS = ["tyler.p@mattsmithrealestategroup.com", "tylerpaul85@gmail.com"];

/** What the signed-in person's roles let them see in menus and search. */
export function useNavAccess(): NavAccess {
  const { isAdmin, roles, user } = useAuth();
  const email = (user?.email ?? "").toLowerCase();

  return useMemo(
    () => ({
      isAdmin,
      isMarketing:
        isAdmin ||
        roles.some((r) => r === "marketing_coordinator" || r === "video_editor" || r === "videographer"),
      canSeeExperiments: isAdmin || EXPERIMENT_EMAILS.includes(email),
      isClientCareOnly: roles.length > 0 && roles.every((r) => r === "client_care"),
    }),
    [isAdmin, roles, email],
  );
}
