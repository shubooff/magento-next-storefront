"use client";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

export function ToastDemo({
  label,
  title,
  description,
}: {
  label: string;
  title: string;
  description: string;
}) {
  return (
    <Button variant="outline" onClick={() => toast.add({ title, description, type: "success" })}>
      {label}
    </Button>
  );
}
