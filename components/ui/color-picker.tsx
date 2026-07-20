"use client";

import { useEffect, useState } from "react";
import { HexColorPicker } from "react-colorful";
import { Dices, Pipette } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { normalizeHexColor, randomProfileColor } from "@/lib/profileJson";
import { cn } from "@/lib/utils";

function eyeDropperSupported() {
  return typeof window !== "undefined" && "EyeDropper" in window;
}

export function ColorPicker({
  value,
  onChange,
  disabled,
  className,
  "aria-label": ariaLabel = "Pick color",
}: {
  value?: string | null;
  onChange: (color: string) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const resolved = normalizeHexColor(value) ?? "#64748B";
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(resolved);
  const [picking, setPicking] = useState(false);
  const [canEyeDrop, setCanEyeDrop] = useState(false);

  useEffect(() => {
    setCanEyeDrop(eyeDropperSupported());
  }, []);

  useEffect(() => {
    if (open) setDraft(resolved);
  }, [open, resolved]);

  const draftHex = normalizeHexColor(draft);
  const canApply = Boolean(draftHex) && draftHex !== resolved && !disabled;

  const applyColor = () => {
    if (!draftHex || disabled) return;
    onChange(draftHex);
    setOpen(false);
  };

  const pickFromScreen = async () => {
    if (!eyeDropperSupported() || disabled) return;
    type EyeDropperResult = { sRGBHex: string };
    type EyeDropperCtor = new () => { open: () => Promise<EyeDropperResult> };
    const EyeDropper = (window as unknown as { EyeDropper: EyeDropperCtor }).EyeDropper;
    setPicking(true);
    try {
      const result = await new EyeDropper().open();
      const hex = normalizeHexColor(result.sRGBHex);
      if (hex) setDraft(hex);
    } catch {
      // User cancelled the eyedropper.
    } finally {
      setPicking(false);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setDraft(resolved);
      }}
    >
      <PopoverTrigger
        disabled={disabled}
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            aria-label={ariaLabel}
            className={cn("h-8 gap-2 px-2", className)}
          />
        }
      >
        <span
          className="size-4 shrink-0 rounded-full border border-border shadow-sm"
          style={{ backgroundColor: resolved }}
          aria-hidden
        />
        <span className="font-mono text-xs tabular-nums">{resolved}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto gap-3 p-3">
        <HexColorPicker
          color={draftHex ?? resolved}
          onChange={(c) => setDraft(c.toUpperCase())}
          className="h-44! w-66!"
        />
        <div className="flex items-center gap-2">
          <Input
            value={draft}
            disabled={disabled || picking}
            onChange={(e) => setDraft(e.target.value.toUpperCase())}
            maxLength={7}
            spellCheck={false}
            className="h-8 font-mono text-xs uppercase"
            aria-label="Hex color"
          />
          {canEyeDrop ? (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={disabled || picking}
              title="Pick color from screen"
              aria-label="Pick color from screen"
              onClick={() => void pickFromScreen()}
            >
              <Pipette />
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            disabled={disabled || picking}
            title="Random color"
            aria-label="Random color"
            onClick={() => setDraft(randomProfileColor())}
          >
            <Dices />
          </Button>
        </div>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!canApply || picking}
            onClick={applyColor}
          >
            Use color
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
