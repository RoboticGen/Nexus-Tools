"use client";

import { Button } from "@nexus-tools/design-system/components/ui/button";
import { ConfirmDialog } from "@nexus-tools/design-system/components/ui/confirm-dialog";
import { Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { useDevice } from "@nexus-tools/design-system/hooks/use-device";

// The real car's SDK. Programs import it as `obocar`, so that is its name on the car.
const SDK_FILE = "obocar.py";
// Read straight from the repo's main branch on every install, so a push there reaches the cars with no release of this app.
const SDK_URL = "https://raw.githubusercontent.com/RoboticGen/obo-car-sdk/main/obocar.py";
const SDK_MAX_SIZE = 200_000; // characters; the SDK is about 22,000

async function downloadSdk() {
  // Gives up after 20 s, so a stalled network can't leave the notice up for good.
  const response = await fetch(SDK_URL, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  const code = await response.text();
  // A Wi-Fi sign-in page also answers "ok": accept only what really is the SDK, at a size the car can hold.
  if (!code.includes("class OBOCar") || code.length > SDK_MAX_SIZE) throw new Error("that isn't the SDK file");
  return code;
}

/** Saves the latest OBO Car SDK from GitHub to the car, asking first if the car already has it. */
export function InstallSdkButton({ device }: { device: Pick<ReturnType<typeof useDevice>, "isConnected" | "listFiles" | "save"> }) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const install = async () => {
    setConfirming(false);
    setBusy(true);
    const notice = toast.loading("Getting the latest OBO Car SDK from GitHub and saving it to the car…");
    try {
      await device.save(SDK_FILE, await downloadSdk());
    } catch (error) {
      toast.error(`Couldn't get the OBO Car SDK from GitHub: ${error instanceof Error ? error.message : String(error)}. Check the internet connection and try again.`);
    } finally {
      toast.dismiss(notice);
      setBusy(false);
    }
  };

  const ask = async () => {
    setBusy(true);
    const files = await device.listFiles();
    setBusy(false);
    if (!files) return;
    if (files.some((file) => file.name === SDK_FILE)) setConfirming(true);
    else await install();
  };

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="m-2 shrink-0"
        onClick={() => void ask()}
        disabled={!device.isConnected || busy}
        title={device.isConnected ? `Save the latest OBO Car SDK from GitHub to the car as ${SDK_FILE}` : "Connect device first"}
      >
        <Download aria-hidden="true" />
        Install OBO Car SDK
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Replace ${SDK_FILE} on the car?`}
        description="The copy on the car will be replaced with the latest from GitHub. Other files stay."
        confirmLabel="Replace"
        tone="danger"
        onConfirm={install}
      />
    </>
  );
}
