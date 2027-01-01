"use client";

import { notFound } from "next/navigation";
import { useState } from "react";
import {
  ColorPicker,
  ColorPickerInput,
  ColorPickerSwatch,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
} from "@ui-sdk/react/color-picker";
import {
  ImageCropper,
  ImageCropperGrid,
  ImageCropperHandle,
  ImageCropperImage,
  ImageCropperSelection,
  ImageCropperViewport,
} from "@ui-sdk/react/image-cropper";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { Menubar } from "@ui-sdk/react/menubar";
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "@ui-sdk/react/slider";
import {
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
} from "@ui-sdk/react/token-input";
import {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuItem,
  TriggerMenuList,
} from "@ui-sdk/react/trigger-menu";
import { XIcon } from "lucide-react";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { Card, StatusPill } from "@/components/ui/Primitives.jsx";

const MENTION_ITEMS = [
  { value: "owner", label: "Owner" },
  { value: "warden", label: "Warden" },
  { value: "plumber", label: "Plumber" },
];

export default function OwnerUIShowcasePage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }
  const { showToast } = useToast();
  const [brandColor, setBrandColor] = useState("#4F46E5");
  const [fontScale, setFontScale] = useState(100);

  return (
    <>
      <div className="space-y-5">
        <div>
          <h1 className="font-display text-xl font-bold text-foreground">
            UI SDK Component Showcase (Internal Reference)
          </h1>
          <p className="text-xs text-muted-foreground">
            Demonstrates specialized UI SDK components intentionally kept out of core tenant/financial forms so primary workflows remain simple and reliable.
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-foreground">Color Picker</h2>
              <StatusPill status="INFO" label="Optional Branding" />
            </div>
            <p className="text-xs text-muted-foreground">
              Kept separate from semantic status colors (Active green, Warning amber, Danger rose).
            </p>
            <ColorPicker value={brandColor} onValueChange={setBrandColor} className="space-y-2.5">
              <div className="flex items-center gap-2">
                <ColorPickerSwatch className="h-9 w-9 rounded-xl border border-border" />
                <ColorPickerInput
                  id="brand-color-input"
                  name="brandColor"
                  aria-label="Brand hex color"
                  className="min-h-[40px] flex-1 rounded-xl border border-border px-3 text-xs font-mono"
                />
              </div>
              <ColorPickerSwatches className="flex gap-2">
                {["#4F46E5", "#059669", "#0284C7", "#7C3AED"].map((c) => (
                  <ColorPickerSwatchItem
                    key={c}
                    value={c}
                    className="h-7 w-7 rounded-lg border border-border"
                  />
                ))}
              </ColorPickerSwatches>
            </ColorPicker>
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-foreground">Slider (Non-Financial)</h2>
              <StatusPill status="INFO" label="Preference Demo" />
            </div>
            <p className="text-xs text-muted-foreground">
              Financial values strictly use NumberInput for exact integer rupee/paisa precision.
            </p>
            <Slider
              value={fontScale}
              min={90}
              max={120}
              step={5}
              onValueChange={setFontScale}
              className="space-y-2"
            >
              <div className="flex justify-between text-xs font-semibold">
                <span>Preview Scale</span>
                <SliderValue className="tabular-nums" />
              </div>
              <SliderControl className="flex h-7 items-center">
                <SliderTrack className="relative h-2 w-full rounded-full bg-muted">
                  <SliderIndicator className="h-full rounded-full bg-primary" />
                  <SliderThumb
                    aria-label="Preview scale percentage"
                    className="top-1/2 h-5 w-5 -translate-y-1/2 rounded-full border-2 border-primary bg-white shadow"
                  />
                </SliderTrack>
              </SliderControl>
            </Slider>
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-foreground">
                Token Input &amp; Trigger Menu
              </h2>
              <StatusPill status="INFO" label="Internal Reference" />
            </div>
            <p className="text-xs text-muted-foreground">
              Type @ to tag staff references cleanly without complicating tenant complaint forms.
            </p>
            <TokenInput
              renderToken={(token) => (
                <TokenInputToken className="inline-flex items-center gap-1 rounded-lg bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
                  {token.label}
                  <TokenInputTokenRemove aria-label="Remove tag">
                    <XIcon className="h-3 w-3" aria-hidden="true" />
                  </TokenInputTokenRemove>
                </TokenInputToken>
              )}
              className="min-h-[44px] rounded-xl border border-border bg-surface p-2 text-xs"
            >
              <TokenInputEditor placeholder="Type @ to mention staff…" className="outline-none" />
              <TriggerMenu triggers={[{ char: "@", type: "mention", items: MENTION_ITEMS }]}>
                <TriggerMenuContent className="z-50 rounded-xl border border-border bg-surface p-1 shadow-lg">
                  <TriggerMenuList>
                    {(state) =>
                      state.items.map((item) => (
                        <TriggerMenuItem
                          key={item.value}
                          value={item.value}
                          label={item.label}
                          className="cursor-pointer rounded-lg px-3 py-1.5 text-xs data-[highlighted]:bg-primary-soft"
                        >
                          {item.label}
                        </TriggerMenuItem>
                      ))
                    }
                  </TriggerMenuList>
                </TriggerMenuContent>
              </TriggerMenu>
            </TokenInput>
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-foreground">
                Menubar &amp; Image Cropper
              </h2>
              <StatusPill status="INFO" label="Desktop / Avatar" />
            </div>
            <Menubar className="flex gap-1 rounded-xl border border-border bg-background p-1">
              <Menu onAction={(v) => showToast(`Selected ${v}`, "info")}>
                <MenuTrigger className="rounded-lg px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-surface">
                  View
                </MenuTrigger>
                <MenuContent className="z-50 rounded-xl border border-border bg-surface p-1 text-xs shadow-lg">
                  <MenuItem value="Occupancy" className="cursor-pointer rounded-lg px-3 py-1.5 data-[highlighted]:bg-primary-soft">
                    Occupancy Grid
                  </MenuItem>
                  <MenuItem value="Reports" className="cursor-pointer rounded-lg px-3 py-1.5 data-[highlighted]:bg-primary-soft">
                    Monthly Reports
                  </MenuItem>
                </MenuContent>
              </Menu>
            </Menubar>
            <ImageCropper src="/icons/icon-512.png" className="max-w-none space-y-2">
              <ImageCropperViewport className="relative h-32 w-full overflow-hidden rounded-xl border border-border bg-background">
                <ImageCropperImage alt="PG icon crop preview" />
                <ImageCropperSelection className="border-2 border-primary">
                  <ImageCropperGrid />
                </ImageCropperSelection>
                <ImageCropperHandle position="se" className="h-3 w-3 rounded-full bg-primary" />
              </ImageCropperViewport>
            </ImageCropper>
          </Card>
        </div>
      </div>
    </>
  );
}
