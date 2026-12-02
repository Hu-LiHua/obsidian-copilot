import { EVENT_NAMES } from "@/constants";
import { EventTargetContext, useApp } from "@/context";
import { getActiveNoteForChat } from "@/lib/diffCarrier";
import { TFile } from "obsidian";
import { useContext, useEffect, useState } from "react";

export function useActiveFile() {
  const app = useApp();
  const [activeFile, setActiveFile] = useState<TFile | null>(() => getActiveNoteForChat(app));
  const eventTarget = useContext(EventTargetContext);

  useEffect(() => {
    const handleActiveLeafChange = () => {
      setActiveFile(getActiveNoteForChat(app));
    };
    eventTarget?.addEventListener(EVENT_NAMES.ACTIVE_LEAF_CHANGE, handleActiveLeafChange);
    return () => {
      eventTarget?.removeEventListener(EVENT_NAMES.ACTIVE_LEAF_CHANGE, handleActiveLeafChange);
    };
  }, [app, eventTarget]);

  return activeFile;
}
