"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { SmoothScrollProvider } from "@/components/providers/SmoothScrollProvider";
import { CartDrawer } from "@/components/ecommerce/CartDrawer";
import { Navbar } from "@/components/navigation/Navbar";
import { AnnouncementBar } from "@/components/sections/AnnouncementBar";
import { WhatsAppFloat } from "@/components/ui/WhatsAppFloat";

export function StorefrontChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdminRoute = pathname?.startsWith("/admin");

  if (isAdminRoute) {
    return <>{children}</>;
  }

  return (
    <SmoothScrollProvider>
      <AnnouncementBar />
      <Navbar />
      {children}
      <CartDrawer />
      <WhatsAppFloat />
    </SmoothScrollProvider>
  );
}
