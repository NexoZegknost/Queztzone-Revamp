"use client";

import { GiftIcon, MoonIcon, SettingsIcon, SunIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const themes = [
  { value: "light", name: "Sáng", Icon: SunIcon },
  { value: "dark", name: "Tối", Icon: MoonIcon },
  { value: "noel", name: "Noel", Icon: GiftIcon },
];

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export function SettingsMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Cài đặt giao diện" />}>
        <SettingsIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 p-2">
        <Options />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Chỉ được dựng khi menu mở, nên đọc thẳng lựa chọn hiện tại từ <html>. */
function Options() {
  const root = document.documentElement.classList;
  const [theme, setTheme] = useState(root.contains("noel") ? "noel" : root.contains("dark") ? "dark" : "light");
  const [motion, setMotion] = useState(!root.contains("still"));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const item = "min-h-11 gap-3 px-2.5 text-base [&_svg:not([class*='size-'])]:size-5";

  return (
    <>
      <DropdownMenuRadioGroup
        value={theme}
        onValueChange={(value: string) => {
          // Giống themeScript trong app/layout.tsx.
          root.toggle("dark", value !== "light");
          root.toggle("noel", value === "noel");
          save("theme", value);
          setTheme(value);
        }}
      >
        <DropdownMenuLabel className="px-2.5 text-sm">Giao diện</DropdownMenuLabel>
        {themes.map(({ value, name, Icon }) => (
          <DropdownMenuRadioItem key={value} value={value} className={item}>
            <Icon aria-hidden />
            {name}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      {theme === "noel" && (
        <DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem
            className={item}
            disabled={reduced}
            checked={motion && !reduced}
            onCheckedChange={(on) => {
              root.toggle("still", !on);
              save("effects", on ? "on" : "off");
              setMotion(on);
            }}
          >
            {reduced ? "Máy đang tắt chuyển động" : "Tuyết rơi, xe tuần lộc"}
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
      )}
    </>
  );
}
