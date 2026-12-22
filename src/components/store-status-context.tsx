"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { DEFAULT_DELIVERY_CONFIG, formatDeliveryChargeBanner } from "@/lib/delivery-slabs";

const DEFAULT_DELIVERY_BANNER = formatDeliveryChargeBanner(DEFAULT_DELIVERY_CONFIG);

type StoreStatusContextType = {
  isStoreOpen: boolean;
  announcementText: string;
  announcementActive: boolean;
  deliveryBanner: string;
  toggleStoreStatus: () => void;
  setStoreOpen: (open: boolean) => void;
};

const StoreStatusContext = createContext<StoreStatusContextType>({
  isStoreOpen: true,
  announcementText: "",
  announcementActive: false,
  deliveryBanner: DEFAULT_DELIVERY_BANNER,
  toggleStoreStatus: () => {},
  setStoreOpen: () => {},
});

export function StoreStatusProvider({ children }: { children: ReactNode }) {
  const [isStoreOpen, setIsStoreOpen] = useState<boolean>(true);
  const [announcementText, setAnnouncementText] = useState<string>("");
  const [announcementActive, setAnnouncementActive] = useState<boolean>(false);
  const [deliveryBanner, setDeliveryBanner] = useState<string>(DEFAULT_DELIVERY_BANNER);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/store/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (active && json?.success && json.data) {
          if (typeof json.data.isStoreOpen === "boolean") {
            setIsStoreOpen(json.data.isStoreOpen);
          }
          if (typeof json.data.announcementText === "string") {
            setAnnouncementText(json.data.announcementText);
          }
          if (typeof json.data.announcementActive === "boolean") {
            setAnnouncementActive(json.data.announcementActive);
          }
          if (typeof json.data.deliveryBanner === "string" && json.data.deliveryBanner) {
            setDeliveryBanner(json.data.deliveryBanner);
          }
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.body.classList.toggle("store-offline", !isStoreOpen);
    }
  }, [isStoreOpen]);

  const persistStoreStatus = async (next: boolean) => {
    try {
      await fetch("/api/v1/admin/settings/store", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "store_status", value: { isOpen: next } }),
      });
    } catch {
      // ignore non-admin or offline errors
    }
  };

  const toggleStoreStatus = () => {
    setIsStoreOpen((prev) => {
      const next = !prev;
      if (typeof document !== "undefined") {
        document.body.classList.toggle("store-offline", !next);
      }
      void persistStoreStatus(next);
      return next;
    });
  };

  const setStoreOpen = (open: boolean) => {
    setIsStoreOpen(open);
    if (typeof document !== "undefined") {
      document.body.classList.toggle("store-offline", !open);
    }
    void persistStoreStatus(open);
  };

  return (
    <StoreStatusContext.Provider
      value={{ isStoreOpen, announcementText, announcementActive, deliveryBanner, toggleStoreStatus, setStoreOpen }}
    >
      {children}
    </StoreStatusContext.Provider>
  );
}

export function useStoreStatus() {
  return useContext(StoreStatusContext);
}
