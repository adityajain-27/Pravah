import { Suspense } from "react";
import { DispatchView } from "@/components/logistics/DispatchView";

export default function DispatchPage() {
  return (
    <Suspense fallback={null}>
      <DispatchView />
    </Suspense>
  );
}
