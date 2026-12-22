import { cn } from "cn";
import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { StudioHeader } from "../ui/studio-header";
import { RendersPopover } from "./renders-popover";

/** Studio top bar: brand, navigation, page actions and the render queue. */
export function AppHeader({ actions, children }: { actions?: ReactNode; children?: ReactNode }) {
  return (
    <StudioHeader
      title="Video Engine"
      actions={
        <>
          {actions}
          <RendersPopover />
        </>
      }
    >
      <nav className="flex min-w-0 items-center gap-1 rounded-full border border-border bg-surface-1 p-1">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            cn(
              "rounded-full px-3.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
              isActive && "bg-primary text-primary-foreground shadow-glow hover:text-primary-foreground",
            )
          }
        >
          Library
        </NavLink>
        {children}
      </nav>
    </StudioHeader>
  );
}
