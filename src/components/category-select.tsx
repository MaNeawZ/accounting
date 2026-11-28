"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import type { ExpenseCategory } from "@/lib/category-schema";

type Props = { options: ExpenseCategory[]; initialValue?: string; allowCreate?: boolean; required?: boolean; onSelectionChange?: () => void };

export function CategorySelect({ options, initialValue = "", allowCreate = false, required = false, onSelectionChange }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState(options);
  const [value, setValue] = useState(initialValue);
  const [query, setQuery] = useState(options.find(item => item.id === initialValue)?.name ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const normalized = query.normalize("NFKC").trim().replace(/\s+/g, " ");
  const matches = items.filter(item => (!searching && value) || item.name.toLocaleLowerCase().includes(normalized.toLocaleLowerCase()));
  const choices = !required && !normalized ? [{ id: "", name: "ทุกประเภท" }, ...matches] : matches;
  const canCreate = allowCreate && normalized.length > 0 && !items.some(item => item.name.toLocaleLowerCase() === normalized.toLocaleLowerCase());
  const count = choices.length + Number(canCreate);

  function select(item: ExpenseCategory) {
    setValue(item.id); setQuery(item.id ? item.name : ""); setOpen(false); setError(""); setSearching(false);
    input.current?.setCustomValidity("");
    onSelectionChange?.();
  }

  async function create() {
    if (creating) return;
    setCreating(true); setError("");
    try {
      const response = await fetch("/api/expense-categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: normalized }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "เพิ่มประเภทไม่สำเร็จ");
      const category = result.category as ExpenseCategory;
      setItems(previous => previous.some(item => item.id === category.id) ? previous : [...previous, category]);
      select(category);
      input.current?.focus();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "เพิ่มประเภทไม่สำเร็จ กรุณาลองใหม่"); }
    finally { setCreating(false); }
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") { setOpen(false); return; }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault(); setOpen(true);
      setActive(previous => Math.max(0, Math.min(count - 1, open ? previous + (event.key === "ArrowDown" ? 1 : -1) : 0)));
    }
    if (event.key === "Enter" && open) {
      event.preventDefault();
      if (choices[active]) select(choices[active]);
      else if (canCreate) void create();
    }
  }

  return <div className="category-picker" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <label htmlFor={id}>ประเภทรายจ่าย</label>
    <input type="hidden" name="category" value={value} />
    <input ref={input} id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={open && count > 0 ? `${id}-option-${Math.min(active, count - 1)}` : undefined} autoComplete="off" placeholder={required ? "พิมพ์ค้นหาหรือเพิ่มประเภทใหม่" : "ค้นหาประเภท / ทุกประเภท"} value={query} maxLength={60} required={required} disabled={creating}
      onFocus={event => { event.currentTarget.select(); setSearching(false); setOpen(true); setActive(Math.max(0, items.findIndex(item => item.id === value))); }}
      onChange={event => {
        const text = event.target.value;
        const match = items.find(item => item.name === text);
        setQuery(text); setValue(match?.id ?? ""); setSearching(true); setOpen(true); setActive(0); setError("");
        event.target.setCustomValidity(text && !match ? "กรุณาเลือกประเภทจากรายการ หรือกดเพิ่มประเภทใหม่" : "");
        onSelectionChange?.();
      }} onKeyDown={keyDown} />
    {open && <div className="category-menu"><div id={`${id}-list`} role="listbox" aria-label="ประเภทค่าใช้จ่าย">
      {choices.map((item, index) => <button type="button" role="option" aria-selected={item.id === value} id={`${id}-option-${index}`} className={active === index ? "is-active" : ""} key={item.id} onMouseDown={event => event.preventDefault()} onMouseEnter={() => setActive(index)} onClick={() => select(item)}>{item.name}{item.id === value && item.id && <span aria-hidden="true">✓</span>}</button>)}
      {canCreate && <button type="button" role="option" aria-selected={false} id={`${id}-option-${choices.length}`} className={`category-add ${active === choices.length ? "is-active" : ""}`} disabled={creating} onMouseDown={event => event.preventDefault()} onMouseEnter={() => setActive(choices.length)} onClick={() => void create()}>{creating ? "กำลังเพิ่มประเภท…" : `＋ เพิ่ม “${normalized}”`}</button>}
    </div>{!count && <p className="category-empty">ไม่พบประเภทที่ค้นหา</p>}</div>}
    {allowCreate && <p className="field-hint">พิมพ์ชื่อแล้วเลือกจากรายการ หรือกดเพิ่มเพื่อสร้างประเภทใหม่</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
