"use client";

import { useEffect, useRef } from "react";
import { trackViewItem, type Ga4Item } from "@/lib/analytics/datalayer";

export function ProductViewTracker({ item }: { item: Ga4Item }) {
  const firedFor = useRef<string | null>(null);

  useEffect(() => {
    const key = `${item.item_id}:${item.item_variant ?? ""}`;
    if (firedFor.current === key) return;
    firedFor.current = key;
    trackViewItem(item);
  }, [item]);

  return null;
}
