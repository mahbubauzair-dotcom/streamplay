#!/usr/bin/env python3
"""Surgical patch for webseries-discovery.tsx — Xtream sidebar integration."""
import re

P = "/home/z/my-project/src/components/webseries/webseries-discovery.tsx"
src = open(P, encoding="utf-8").read()

# 1) Replace the broken grid container + chips header with sidebar layout
old_grid = '''      <div className={hasSeasonData ? "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_246px]" : ""}>
        <div className="min-w-0">
          {/* language chips */}
          <nav id="languages" aria-label="Series languages" className="scroll-mt-24 pb-1 pt-5">'''
new_grid = '''      <div
        className={
          hasSeasonData
            ? "grid items-start gap-6 lg:grid-cols-[276px_minmax(0,1fr)_246px]"
            : "grid items-start gap-6 lg:grid-cols-[276px_minmax(0,1fr)]"
        }
      >
        {/* Xtream-style category rail (desktop) — chips remain below lg */}
        <div className="hidden lg:block">
          <CatalogSidebar
            title="Categories"
            totalCount={initialTotal}
            totalLabel="series"
            allLabel="All Series"
            groups={sidebarGroups}
            activeKey={sidebarActiveKey}
            onSelect={sidebarSelect}
            onReset={clearAll}
            hasSelection={hasFilters}
            searchPlaceholder="Search categories..."
          />
        </div>
        <div className="min-w-0">
          {/* language chips (mobile/tablet — the desktop rail replaces them) */}
          <nav id="languages" aria-label="Series languages" className="scroll-mt-24 pb-1 pt-5 lg:hidden">'''
assert old_grid in src, "grid block not found"
src = src.replace(old_grid, new_grid, 1)

# 2) Insert sidebar group builder before `return (`
anchor = "  return (\n    <>\n      <div\n        className={"
builder = '''  // Xtream-style left rail — language / years / seasons groups with live counts.
  const sidebarGroups: SidebarGroup[] = []
  if (facets.languages.length > 0) {
    sidebarGroups.push({
      label: "Language",
      entries: facets.languages.slice(0, 16).map((l) => ({ key: `l:${l.code}`, label: langLabel(l.code), count: l.count })),
    })
  }
  if (facets.years.length > 0) {
    sidebarGroups.push({
      label: "Years",
      entries: facets.years.slice(0, 12).map((y) => ({ key: `y:${y.year}`, label: String(y.year), count: y.count })),
    })
  }
  if (facets.seasons.length > 0) {
    sidebarGroups.push({
      label: "Seasons",
      entries: facets.seasons
        .filter((s) => s.seasons >= 1 && s.seasons <= 10)
        .map((s) => ({
          key: `s:${s.seasons}`,
          label: `${s.seasons} season${s.seasons === 1 ? "" : "s"}+`,
          count: s.count,
        })),
    })
  }
  const sidebarActiveKey =
    state.language !== "" ? `l:${state.language}` : state.year !== "" ? `y:${state.year}` : state.seasons !== "" ? `s:${state.seasons}` : ""
  const sidebarSelect = (key: string) => {
    if (key === "") {
      clearAll()
      return
    }
    const sep = key.indexOf(":")
    const kind = key.slice(0, sep)
    const value = key.slice(sep + 1)
    if (kind === "l") change("language", value)
    else if (kind === "y") change("year", value)
    else if (kind === "s") change("seasons", value)
  }

'''
assert anchor in src, "return anchor not found"
src = src.replace(anchor, builder + anchor, 1)

# 3) Language + year selects hidden on lg (sidebar covers them)
n_lang = src.count('className={`max-w-[175px] ${selectClasses}`}')
src = src.replace('className={`max-w-[175px] ${selectClasses}`}', 'className={`max-w-[175px] lg:hidden ${selectClasses}`}')
print(f"selects patched: {n_lang}")

open(P, "w", encoding="utf-8").write(src)
print("webseries-discovery.tsx patched OK")
