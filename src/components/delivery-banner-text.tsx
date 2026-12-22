"use client";

import { useStoreStatus } from "@/components/store-status-context";

export function LiveDeliveryBannerText() {
  const { deliveryBanner } = useStoreStatus();
  return <>{deliveryBanner}</>;
}
