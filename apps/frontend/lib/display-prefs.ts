"use client";

import { useEffect, useState } from "react";

const SHOW_UNSET_STAGE_CUSTOMERS_KEY = "mindray.dashboard.showUnsetStageCustomers";
const DISPLAY_PREFS_EVENT = "mindray-display-prefs";

/** Whether map stage cards list customers with no satisfaction value. Default off. */
export function readShowUnsetStageCustomers(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SHOW_UNSET_STAGE_CUSTOMERS_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeShowUnsetStageCustomers(show: boolean) {
  window.localStorage.setItem(SHOW_UNSET_STAGE_CUSTOMERS_KEY, show ? "1" : "0");
  window.dispatchEvent(new Event(DISPLAY_PREFS_EVENT));
}

export function useShowUnsetStageCustomers(): boolean {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const sync = () => setShow(readShowUnsetStageCustomers());
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener(DISPLAY_PREFS_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(DISPLAY_PREFS_EVENT, sync);
    };
  }, []);

  return show;
}
