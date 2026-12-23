import { useEffect, useState } from "react";
import { useAgentAuth } from "@/hooks/use-agent-auth";
import { useAuth } from "@/hooks/use-auth";

const NAME_KEY = "msreg-agent-name";
const EMAIL_KEY = "msreg-agent-email";

function read(key: string) {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

/**
 * The agent's own name and email for request forms, filled in from their
 * sign-in or the last form they sent on this device, so nobody types it twice.
 */
export function useAgentDetails() {
  const { agent } = useAgentAuth();
  const { user } = useAuth();
  const [name, setName] = useState(() => read(NAME_KEY));
  const [email, setEmail] = useState(() => read(EMAIL_KEY));

  useEffect(() => {
    const meta = user?.user_metadata as { first_name?: string; last_name?: string } | undefined;
    const signedInName =
      agent?.full_name || [meta?.first_name, meta?.last_name].filter(Boolean).join(" ");
    const signedInEmail = agent?.email || user?.email;
    if (signedInName) setName((current) => current || signedInName);
    if (signedInEmail) setEmail((current) => current || signedInEmail);
  }, [agent, user]);

  const remember = () => {
    try {
      if (name.trim()) localStorage.setItem(NAME_KEY, name.trim());
      if (email.trim()) localStorage.setItem(EMAIL_KEY, email.trim());
    } catch {
      /* Private browsing: they'll type it again next time */
    }
  };

  return { name, setName, email, setEmail, remember };
}
