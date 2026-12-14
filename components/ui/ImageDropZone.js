"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  checkImageFile,
  fileFromDataTransfer,
  readClipboardImage,
  registerImageZone,
} from "../../lib/imageInput";
import { readImageAsDataUrl } from "../../lib/uploads";

/**
 * One way in for an image slot: file picker, drag and drop, Ctrl+V and a Paste button
 * all end in take(file), which checks type + size and reads the image.
 * rules = { types: ["png","jpeg","svg"], maxMb, what: "logo" }
 */
export function useImageTake({ rules, onImage, onError }) {
  const latest = useRef({ rules, onImage, onError });
  latest.current = { rules, onImage, onError };

  const take = useCallback(async (file) => {
    const { rules: r, onImage: ok, onError: fail } = latest.current;
    const problem = checkImageFile(file, r);
    if (problem) {
      fail?.(problem);
      return;
    }
    try {
      const url = await readImageAsDataUrl(file);
      fail?.(null);
      ok?.(url, file.name || "pasted-image.png", file);
    } catch {
      fail?.(`Could not read that image. Please try another ${r.what}.`);
    }
  }, []);

  // For <input type="file" onChange>
  const fromInput = useCallback(
    (e) => {
      const f = e.target.files?.[0];
      e.target.value = ""; // so the same file can be picked again
      if (f) take(f);
    },
    [take]
  );

  // For a "Paste" button (Clipboard API)
  const paste = useCallback(async () => {
    const res = await readClipboardImage();
    if (res.error) latest.current.onError?.(res.error);
    else take(res.file);
  }, [take]);

  return { take, fromInput, paste };
}

/**
 * Lets Ctrl+V reach this slot. `active()` = the slot is under the mouse or focused.
 * `fallback` = gets pastes and drops nobody else wants (the open modal, the canvas…).
 */
export function useImagePasteTarget({ take, enabled = true, fallback = false, active, onNoImage, elementRef }) {
  const latest = useRef({ take, enabled, fallback, active, onNoImage, elementRef });
  latest.current = { take, enabled, fallback, active, onNoImage, elementRef };

  useEffect(
    () =>
      registerImageZone({
        enabled: () => !!latest.current.enabled,
        fallback: () => !!latest.current.fallback,
        active: () => !!latest.current.active?.(),
        el: () => latest.current.elementRef?.current || null,
        take: (f) => latest.current.take(f),
        noImage: () => latest.current.onNoImage?.(),
      }),
    []
  );
}

/**
 * Wrap any upload box with this. Drop a file on it, or point at it / tab to it
 * and press Ctrl+V. Shows a highlight while a file is dragged over it.
 */
export default function ImageDropZone({
  take,
  onError,
  what = "image",
  fallback = false,
  enabled = true,
  dropLabel = "Drop image here",
  className = "",
  overlayClassName = "rounded-2xl",
  children,
  ...rest
}) {
  const hoverRef = useRef(false);
  const focusRef = useRef(false);
  const depth = useRef(0);
  const boxRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  useImagePasteTarget({
    take,
    enabled,
    fallback,
    elementRef: boxRef,
    active: () => hoverRef.current || focusRef.current,
    onNoImage: () =>
      onError?.(`There is no image on the clipboard. Copy an image (or take a screenshot), then press Ctrl+V to add your ${what}.`),
  });

  const isFileDrag = (e) => Array.from(e.dataTransfer?.types || []).includes("Files");

  return (
    <div
      {...rest}
      ref={boxRef}
      className={`relative ${className}`}
      onMouseEnter={() => (hoverRef.current = true)}
      onMouseLeave={() => (hoverRef.current = false)}
      onFocus={() => (focusRef.current = true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) focusRef.current = false;
      }}
      onDragEnter={(e) => {
        if (!enabled || !isFileDrag(e)) return;
        e.preventDefault();
        depth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (!enabled || !isFileDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setDragging(false);
      }}
      onDrop={(e) => {
        depth.current = 0;
        setDragging(false);
        if (!enabled) return;
        e.preventDefault();
        e.stopPropagation();
        const file = fileFromDataTransfer(e.dataTransfer);
        if (file) take(file);
        else
          onError?.(
            `That was not a file. To use an image from a web page, save it to your computer first, then drop the file here or copy it and press Ctrl+V.`
          );
      }}
    >
      {children}
      {dragging && (
        <div
          className={`pointer-events-none absolute inset-0 z-20 flex items-center justify-center border-2 border-dashed border-primary bg-[#F4F1FF]/95 text-xs font-bold text-primary backdrop-blur-[1px] ${overlayClassName}`}
        >
          {dropLabel}
        </div>
      )}
    </div>
  );
}
