"use client";

import { ZoomInIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/* eslint-disable @next/next/no-img-element -- ảnh đã thu nhỏ sẵn và có thể nằm ở kho khác */
export function ZoomImage({ src, alt }: { src: string; alt: string }) {
  return (
    <Dialog>
      <span className="flex flex-col items-start gap-1">
        <img
          src={src}
          alt={alt}
          className="max-h-80 max-w-full rounded-[14px] border bg-white object-contain"
        />
        <DialogTrigger
          render={<Button variant="ghost" className="-ml-3 px-3 font-sans text-sm" />}
        >
          <ZoomInIcon aria-hidden />
          Phóng to hình
        </DialogTrigger>
      </span>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] sm:max-w-5xl">
        <DialogTitle className="flex min-h-7 items-center pr-12">Hình phóng to</DialogTitle>
        <div tabIndex={0} className="overflow-auto rounded-lg bg-white">
          <img src={src} alt={alt} className="w-full min-w-160" />
        </div>
      </DialogContent>
    </Dialog>
  );
}
