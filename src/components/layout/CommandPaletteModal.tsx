"use client";

import {
  Building2,
  CornerDownLeft,
  KeyRound,
  Search,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import type { VerifiedAuthContext } from "@/types/auth";

export interface CommandPaletteNavItem {
  href: string;
  label: string;
  group: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
}

interface CommandAction {
  id: string;
  label: string;
  hint: string;
  category: "Halaman" | "Cabang" | "Akun";
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  auth: VerifiedAuthContext;
  navItems: CommandPaletteNavItem[];
  onClose: () => void;
  onSwitchStore: (storeId: string) => void;
  onOpenPasswordModal: () => void;
}

export function CommandPaletteModal({
  auth,
  navItems,
  onClose,
  onSwitchStore,
  onOpenPasswordModal,
}: CommandPaletteModalProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const allActions = useMemo<CommandAction[]>(() => {
    const items: CommandAction[] = navItems.map((item) => ({
      id: `nav-${item.href}`,
      label: item.label,
      hint: item.group,
      category: "Halaman",
      icon: item.icon,
      onSelect: () => {
        onClose();
        router.push(item.href);
      },
    }));

    if (auth.canSwitchStore && auth.availableStores.length > 1) {
      for (const store of auth.availableStores) {
        if (store.id === auth.store.id) continue;
        items.push({
          id: `store-${store.id}`,
          label: `Pindah ke [${store.code}] ${store.name}`,
          hint: "Ganti cabang aktif",
          category: "Cabang",
          icon: Building2,
          onSelect: () => {
            onClose();
            onSwitchStore(store.id);
          },
        });
      }
    }

    items.push({
      id: "action-change-password",
      label: "Ubah Kata Sandi Akun",
      hint: auth.user.email,
      category: "Akun",
      icon: KeyRound,
      onSelect: () => {
        onClose();
        onOpenPasswordModal();
      },
    });

    return items;
  }, [auth, navItems, onClose, onOpenPasswordModal, onSwitchStore, router]);

  const filtered = useMemo(() => {
    const kw = query.trim().toLowerCase();
    if (!kw) return allActions;
    return allActions.filter(
      (a) =>
        a.label.toLowerCase().includes(kw) ||
        a.hint.toLowerCase().includes(kw) ||
        a.category.toLowerCase().includes(kw),
    );
  }, [allActions, query]);

  const safeIndex =
    filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length === 0 ? 0 : (prev + 1) % filtered.length,
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length === 0
            ? 0
            : (prev - 1 + filtered.length) % filtered.length,
        );
      } else if (e.key === "Enter" && filtered[safeIndex]) {
        e.preventDefault();
        filtered[safeIndex].onSelect();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [filtered, onClose, safeIndex]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Lompat cepat ke halaman atau cabang"
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#161b18]/60 px-3 pt-12 pb-6 sm:pt-20"
      onClick={onClose}
    >
      <div
        className="ledger-enter flex max-h-[78dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Input Pencarian */}
        <div className="ledger-divider flex items-center gap-2.5 px-4 py-3">
          <Search
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-copper"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Ketik nama menu, cabang, atau aksi..."
            className="min-h-10 flex-1 bg-transparent text-sm font-medium text-ink placeholder:text-ink-muted outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup lompat cepat"
            className="flex min-h-9 min-w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Daftar Hasil */}
        <div className="flex-1 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs font-semibold text-ink-muted">
              Tidak ada menu atau cabang yang cocok dengan &ldquo;{query}
              &rdquo;.
            </div>
          ) : (
            <ul role="listbox" className="space-y-1">
              {filtered.map((item, idx) => {
                const Icon = item.icon;
                const isSelected = idx === safeIndex;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={item.onSelect}
                      className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition ${
                        isSelected
                          ? "bg-pine text-white"
                          : "text-ink hover:bg-surface-muted"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            isSelected
                              ? "bg-copper text-white"
                              : "bg-surface-muted text-pine"
                          }`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold">
                            {item.label}
                          </div>
                          <div
                            className={`truncate text-[11px] ${
                              isSelected ? "text-[#d8ede4]" : "text-ink-muted"
                            }`}
                          >
                            {item.category} · {item.hint}
                          </div>
                        </div>
                      </div>
                      {isSelected && (
                        <CornerDownLeft
                          aria-hidden="true"
                          className="h-3.5 w-3.5 shrink-0 text-[#d8ede4]"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer Petunjuk Keyboard */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-canvas-border bg-surface-muted/70 px-4 py-2.5 text-[11px] font-semibold text-ink-muted">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="rounded border border-canvas-border bg-white px-1.5 py-0.5 font-mono text-[10px] text-ink">
                ↑↓
              </kbd>{" "}
              Pilih
            </span>
            <span>
              <kbd className="rounded border border-canvas-border bg-white px-1.5 py-0.5 font-mono text-[10px] text-ink">
                Enter
              </kbd>{" "}
              Buka
            </span>
            <span>
              <kbd className="rounded border border-canvas-border bg-white px-1.5 py-0.5 font-mono text-[10px] text-ink">
                Esc
              </kbd>{" "}
              Tutup
            </span>
          </div>
          <span className="font-mono text-[10px] text-pine">
            [{auth.store.code}] {auth.store.name}
          </span>
        </div>
      </div>
    </div>
  );
}
