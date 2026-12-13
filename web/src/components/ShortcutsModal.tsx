import { Keyboard } from "lucide-react";
import { useEffect, useState } from "react";
import { Kbd, Modal } from "./ui";

const SHORTCUT_GROUPS: Array<{ title: string; items: Array<{ keys: string[]; label: string }> }> = [
  {
    title: "Navigation & Search",
    items: [
      { keys: ["⌘", "K"], label: "Open Global Command Palette & Quick Jump" },
      { keys: ["⌘", "B"], label: "Collapse or expand desktop sidebar" },
      { keys: ["?"], label: "Show or hide keyboard shortcuts" },
    ],
  },
  {
    title: "Dialogs, Drawers & Lists",
    items: [
      { keys: ["↑", "↓"], label: "Move between Command Palette results" },
      { keys: ["↵"], label: "Open highlighted command or workspace" },
      { keys: ["Esc"], label: "Close active modal, drawer, or dropdown" },
    ],
  },
];

export function ShortcutsModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isEditable = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable;
      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "?") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("depioro:open-shortcuts", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("depioro:open-shortcuts", onOpen);
    };
  }, []);

  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Keyboard Shortcuts">
      <div className="space-y-5">
        <p className="flex items-center gap-2 text-xs text-slate-500">
          <Keyboard className="size-4 text-brand-600" />
          Use <Kbd>Ctrl</Kbd> instead of <Kbd>⌘</Kbd> on Windows &amp; Linux.
        </p>
        {SHORTCUT_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">{group.title}</p>
            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-slate-50/40">
              {group.items.map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                  <span className="text-slate-700">{item.label}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {item.keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
