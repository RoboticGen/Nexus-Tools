import { ToggleGroup, ToggleGroupItem } from "@nexus-tools/design-system/components/ui/toggle-group";

import type { LucideIcon } from "lucide-react";

interface Option<T> {
  value: T;
  label: string;
  title?: string;
  icon: LucideIcon;
  iconClass: string;
  disabled?: boolean;
}

/** A switch between modes, such as Blocks / Python. It is as wide as its labels, whatever the width of the panel around it; `large` ones stand out more, with buttons of one size. */
export function ModeSwitch<T extends string>({
  label,
  value,
  options,
  onChange,
  large,
  ...props
}: {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  large?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <ToggleGroup type="single" variant="outline" size={large ? "default" : "sm"} className={large ? "w-full max-w-68 shrink-0" : "shrink-0"} aria-label={label} value={value} onValueChange={(v) => v && onChange(v as T)} {...props}>
      {options.map(({ value, label, icon: Icon, iconClass, ...item }) => (
        <ToggleGroupItem key={value} value={value} className={large ? undefined : "flex-none"} {...item}>
          <Icon aria-hidden="true" className={iconClass} />
          {label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
