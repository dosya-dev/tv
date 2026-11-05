import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { isApiError, type Me, type Workspace } from "@/core";
import { api, loadState, saveState, session } from "./services";

interface Account {
  me: Me | null;
  workspaces: Workspace[];
  workspace: Workspace | null;
  mine: Workspace[];
  sharedWithMe: Workspace[];
  setWorkspace(id: string): void;
  reload(): Promise<void>;
  error: unknown;
}

const AccountContext = createContext<Account | null>(null);

export function useAccount(): Account {
  const a = useContext(AccountContext);
  if (!a) throw new Error("useAccount outside AccountProvider");
  return a;
}

/** The signed-in account: who, and which workspace the TV is browsing. */
export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(() => {
    const u = session.current()?.user;
    return u ? { id: u.id, name: u.name, email: u.email, avatar_url: u.avatar_url } : null;
  });
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const reload = useCallback(async () => {
    try {
      const [m, ws, st] = await Promise.all([api.me(), api.workspaces(), loadState()]);
      setMe(m);
      setWorkspaces(ws);
      const preferred = ws.find((w) => w.id === st.workspaceId) ?? ws.find((w) => w.owner_id === m.id) ?? ws[0] ?? null;
      setWorkspaceId(preferred?.id ?? null);
      setError(null);
    } catch (e) {
      // signed_out is handled by the session listener in App.
      if (!isApiError(e) || e.kind !== "signed_out") setError(e);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const setWorkspace = useCallback((id: string) => {
    setWorkspaceId(id);
    void saveState({ workspaceId: id });
  }, []);

  const value = useMemo<Account>(() => {
    const myId = me?.id;
    return {
      me,
      workspaces,
      workspace: workspaces.find((w) => w.id === workspaceId) ?? null,
      mine: workspaces.filter((w) => w.owner_id === myId),
      sharedWithMe: workspaces.filter((w) => w.owner_id !== myId),
      setWorkspace,
      reload,
      error,
    };
  }, [me, workspaces, workspaceId, setWorkspace, reload, error]);

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

