"use client";

import { demoUser } from "@/lib/data/demo/demo-workspaces";
import { useDemo } from "./demo-store";

export function DemoGreeting() {
  const { state } = useDemo();
  const firstName = (state.profile?.name ?? demoUser.name).trim().split(/\s+/)[0];

  return firstName ? `Olá, ${firstName}` : "Olá";
}
