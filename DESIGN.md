---
name: Carrier Performance
description: A freight forwarder's carrier volumes by sea and air, drawn like a chart table.
colors:
  chart-paper: "#ffffff"
  shoal: "#e8f0f5"
  shoal-edge: "#d3e2ec"
  ink: "#13212c"
  ink-soft: "#3f4e5a"
  ink-faint: "#5e6c77"
  rule: "#d6dee4"
  rule-soft: "#e9eef1"
  rule-strong: "#a9b7c2"
  sea: "#2f6fa3"
  sea-light: "#a6c5df"
  sea-wash: "#e1ecf6"
  air: "#b4407e"
  air-light: "#e3aecb"
  air-wash: "#f6e5ee"
  land: "#5e7d2c"
  land-light: "#c4d4a6"
  land-wash: "#eef3e4"
  india: "#237a73"
  india-light: "#a3d2cc"
  overseas: "#d08a2a"
  overseas-light: "#efcf9c"
  overseas-wash: "#fbf1e1"
  action-hover: "#275d89"
  lane: "#8494a1"
  error: "#a83a1c"
  error-wash: "#fbeae4"
  success: "#2d6a4f"
  carrier-1: "#0f7b70"
  carrier-2: "#e0673a"
  carrier-3: "#6a5fb0"
  carrier-4: "#c49a12"
  carrier-5: "#34495a"
  carrier-6: "#9c6b9e"
typography:
  figure:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 500
    lineHeight: 1.05
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 108"
    fontFeature: "'tnum'"
  title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.005em"
  body:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "'tnum'"
  label:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.3
    fontVariation: "'wdth' 96"
  table:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: 1.4
    fontVariation: "'wdth' 96"
    fontFeature: "'tnum'"
rounded:
  none: "0px"
  control: "6px"
  menu: "8px"
  pill: "99px"
spacing:
  gutter: "28px"
  panel-x: "24px"
  panel-y: "20px"
  field-gap: "10px"
components:
  button-primary:
    backgroundColor: "{colors.sea}"
    textColor: "{colors.chart-paper}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 20px"
  button-primary-hover:
    backgroundColor: "{colors.action-hover}"
  field:
    backgroundColor: "{colors.chart-paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 10px"
  chip:
    backgroundColor: "{colors.chart-paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "28px"
    padding: "0 4px 0 11px"
  panel:
    backgroundColor: "{colors.chart-paper}"
    rounded: "{rounded.none}"
    padding: "20px 24px 22px"
  shell:
    backgroundColor: "{colors.shoal}"
    textColor: "{colors.ink}"
---

# Design System: Carrier Performance

## Overview
**Creative North Star: "The Chart Table"**

The dashboard reads like a sea chart and an air chart laid side by side on one table. The paper is white, the margin is the pale blue of shallow water, and the ink is blue-black. Colour is everywhere but never loud: every hue is a calm mid-tone, and every hue means something. Sea is chart blue, air is rose, transport is green, the India end of a lane is teal and the overseas end amber, and a compared carrier carries one identity colour wherever it appears. Heavy near-black marks are avoided; ink is for text.

The surface is an operating tool for managers, sales staff, carrier negotiations and leadership reviews, on desk monitors and meeting-room projectors, so it is light, quiet and dense without being crowded. Panels share one ruled sheet instead of floating as cards. The chart idea shows itself fully in one place only: the port network, drawn on a faint graticule inside a neatline. Rejected on purpose: the navy-bar admin template with rainbow bars on grey cards, the dark "control tower" with glowing accents, and a grey screen with one blue accent (the first pass of this redesign was sent back for losing colour).

**Key Characteristics:**
- White chart paper, shoal-blue shell, blue-black ink.
- Colour is plentiful but mid-toned, and always encodes mode, lane end or identity, never rank.
- One ruled sheet of square panels, hairlines between them.
- Archivo throughout, its width axis doing the work of a second face.
- Tabular figures everywhere a number appears.

## Colors
Quiet but colourful: calm mid-tone hues, each with a light step and a wash, on neutral paper and ink.

### Primary
- **Chart Blue** (#2f6fa3): sea. TEU charts, the TEU figure, the sea half of every split; also the primary action, focus rings and links.
- **Rose** (#b4407e): air. Airline gross-weight charts, the air-weight figure, air clearance codes.
- **Field Green** (#5e7d2c): transport, in the Mode split.

### Secondary
- **Harbour Teal** (#237a73): the India end of a lane. Indian ports in the network, loading ports, import in the trade split and clearance averages.
- **Cargo Amber** (#d08a2a): the overseas end. Overseas ports, discharge ports, export in the trade split; its wash (#fbf1e1) backs notices. Labels on amber are set in ink.
- **Light steps** (#a6c5df sea, #e3aecb air, #a3d2cc teal, #efcf9c amber): import segments, older years, clearance import codes.
- **Carrier identities** (#0f7b70, #e0673a, #6a5fb0, #c49a12, #34495a, #9c6b9e): compared carriers in pick order, and network sources.

### Neutral
- **Chart Paper** (#ffffff): every reading surface.
- **Shoal** (#e8f0f5) and **Shoal Edge** (#d3e2ec): the shell (brand bar, filters, chips) and hover fills; sign-in pages sit on #f3f7fa.
- **Ink** (#13212c), **Ink Soft** (#3f4e5a), **Ink Faint** (#5e6c77): text only, in that order of importance. Ink Faint is the lightest text allowed (4.69:1 on Shoal).
- **Rule** (#d6dee4), **Rule Soft** (#e9eef1), **Rule Strong** (#a9b7c2): panel hairlines, gridlines and row dividers, control borders and table header rules. **Lane** (#8494a1): network lane lines.

### Named Rules
**The Mode Colour Rule.** Blue is sea, rose is air, green is transport, on every chart and figure. A chart that ranks one mode is drawn in one colour; the row label names each bar.

**The Two Ends Rule.** Teal is the India end of a lane and amber the overseas end: Indian and overseas ports, loading and discharge ports, import and export.

**The Identity Rule.** A compared carrier keeps one colour in its chip, table row, trend line and bar, and never borrows a mode colour.

**The Depth-of-Time Rule.** Years in one chart are steps of one colour, lightest oldest, full colour newest.

**The Quiet Ink Rule.** Ink is for text. Bars, buttons, dots and nodes are drawn in mid-tone colour, never near-black.

## Typography
**Font:** Archivo (variable, width 62–125, weight 100–900), self-hosted from `static/fonts/` because the server has no internet; fallback `system-ui`. One family, with width and weight standing in for a second face: wider and heavier for headline figures, narrower for labels and tables.

### Hierarchy
- **Figure** (500, 32px, line-height 1.05, tracking -0.02em, width 108): headline figures in the band under the shell; TEU in Chart Blue, air weight in Rose, the rest in Ink.
- **Panel title** (600, 15px, 1.3): one per panel, sentence case, with an optional (i) note.
- **Body** (400, 14px, 1.45): base text and controls.
- **Table** (400, 13.5px, width 96): comparison and clearance tables; clearance figures 17px at width 104 so they can be read across a desk.
- **Label** (500, 12px, width 96, Ink Soft): field labels, column heads. Sentence case, no letter-spacing.

### Named Rules
**The Tabular Rule.** Every number is set in tabular figures, so columns of figures line up and do not shift as filters change.

## Layout
Content is capped at 1440px with a 28px gutter (16px under 700px). The shell is full width; its toolbar wraps, with Apply and Reset kept together at the end. Below it, the figure band is a grid of equal tiles divided by 1px rules (the count comes from the template as `--tiles`; under 1100px it re-flows to 3 or 2 columns and the last tile closes the row). The sheet is a 6-column grid with 1px gaps showing the rule colour. Panels span 2, 3, 4 or 6 columns (third, half, wide, full) and stack to one column under 1100px. Panels pad 20px by 24px; titles sit 16px above their charts.

## Elevation & Depth
Flat. Depth comes from tone (shoal shell over paper) and rules, not shadows. Shadows appear only on things that float above the sheet.

**Shadow Vocabulary**
- Menu (`0 1px 2px rgba(19,33,44,.06), 0 12px 32px -8px rgba(19,33,44,.22)`): picker panels.
- Sign-in card (`0 1px 2px rgba(19,33,44,.05), 0 18px 40px -16px rgba(19,33,44,.18)`).
- Dialog (`0 24px 64px -16px rgba(19,33,44,.35)`), over a scrim of rgba(19,33,44,.38).
- Note (`0 8px 24px -6px rgba(19,33,44,.35)`): the ink tooltip for (i) notes.

## Shapes
The sheet and its panels are square. Controls take a small 6px radius, floating menus 8px, chips and dots are round. The port network sits inside a light double neatline: a 1px Rule border with a 1px Rule Soft outline 3px outside it.

## Components
**Shell.** The Shoal band holding the company wordmark (17px, bold, Ink), a 1px divider, the page title, the data period ("1 Jan 2024 – 15 Oct 2026") and the account links, which fill with Shoal Edge on hover. The dashboard's filter toolbar and chips sit on the same band.

**Fields and filter menus.** 36px high, white, Rule Strong border, 6px radius. Hover darkens the border to Ink Faint; focus turns it Chart Blue with a 3px Sea Wash halo. A filter that is narrowing the page is tinted (#f1f6fb, Sea Light border, medium weight). Menus are `<details>` checklists in a 12px-radius panel that grows out of its button and shrinks back into it (230ms in, faster out, no overshoot; opacity only under reduced motion); the motion is interruptible and turns round from where it is, and one menu is open at a time. Inside: an inset search field with a lens (Shoal fill, white on focus) whose match is picked out in bold Chart Blue, 34px rows that react on pointer-down, drawn checkboxes and radios that fill Chart Blue, selected rows tinted Sea Wash, and a picked carrier's identity dot at the row's end. Years are a grid of tiles; branches sit in two columns, and "All locations" (no filter) is never tinted or counted as a choice. Trade and Mode are single-choice menus built over their hidden selects: each option carries its chart colour as a dot (export amber, import teal, sea blue, air rose, transport green, clearance light steps), the chosen row a Chart Blue tick, and a pick closes the menu. From and To are date menus: one month under a header whose month and year are buttons, each swapping the days for a three-column grid to choose from (years limited to those with jobs on record). The chosen day is filled Chart Blue, today is Chart Blue on Shoal, the neighbouring months' days are faint, and days outside the record, or past the other end, are fainter and cannot be picked. Six weeks always, so the menu keeps its height. A pick closes the menu; Clear and Today sit in the footer; arrow keys, Home/End and Page Up/Down walk the days. Controls inside menus are exactly 17px square, never inheriting field padding. Arrow keys walk from the search field through the rows. The footer (Clear, Apply) sits on #f8fafc under a Rule Soft line.

**Buttons.** Primary is solid Chart Blue with white text (36px in the toolbar, 44px on sign-in), deeper blue (#275d89) on hover, a 0.97 press on pointer-down. Danger is Error red. Secondary actions are text buttons in Ink Soft or Chart Blue.

**Chips.** 28px pill, white on the shell, a drawn cross in a 20px circle that fills Shoal on hover. Compared carriers carry their identity dot.

**Figure band.** Figure, then label (600, with a mode dot for TEU and Air weight), then a faint detail line. Measured figures take their mode colour. No boxes.

**Panels.** White cells of the ruled sheet with a 15px title and nothing else in the heading; chart caveats live as comments in the templates, not as on-screen notes.

**Charts.** Gridlines Rule Soft with no tick marks; the panel title names the measure, so axes carry figures only. Ranked bars: one colour per chart (sea blue, rose, teal for loading ports, amber for discharge ports), 22px maximum, 2px radius, value at the end in Ink Soft. A figure inside a bar takes white or ink, whichever reads on that colour. Empty charts show a sentence on a pale panel with a dashed edge. Year volumes: one stacked bar per year (import light, export full) with the year's total set above it. Donuts: 68% cutout, total in the hole, legend with counts beside.

**Port network (signature).** A faint graticule of 72px squares inside a light neatline. Indian ports are solid Harbour Teal dots, overseas ports open Cargo Amber rings; size is TEU. Lanes are Lane slate; lane figures are set in italic, like soundings.

**Loader.** A shipping lane drawing itself between a teal port dot and an amber port ring (static/img/loader.svg, 150px wide) over a frosted acrylic sheet: the page blurred 18px and saturated behind a 66% #f4f8fb tint with a fine grain, the mark centred a little above the middle with one 13px Ink Soft line under it saying what is happening (Loading, Applying filters, Signing in, Signing out). Up while a page loads and whenever it is being left; fades in at 140ms, out at 240ms. Solid #f3f7fa without backdrop blur or under reduced transparency.

**Segmented control.** A Shoal tray; the pressed option is a white tab with a hairline shadow.

**Tables.** Rule Strong under the header, Rule Soft between rows, Shoal on hover; the column leader is bold. The clearance totals row is semibold on Shoal.

**Status tags.** A coloured dot and label: Success active, Error locked, Buff temporary password, Ink Faint deactivated.

## Do's and Don'ts
### Do:
- **Do** draw sea in Chart Blue (#2f6fa3), air in Rose (#b4407e) and transport in Field Green (#5e7d2c), and use their light steps for import and older years.
- **Do** draw the India end of a lane in Harbour Teal (#237a73) and the overseas end in Cargo Amber (#d08a2a).
- **Do** give compared carriers the identity colours (#0f7b70, #e0673a, #6a5fb0, #c49a12, #34495a, #9c6b9e) in pick order.
- **Do** set every figure in tabular numerals and every font from `static/fonts/`.
- **Do** keep panels as cells of the one ruled sheet (1px gaps in Rule #d6dee4, square corners).
- **Do** show focus as a Chart Blue edge with a 3px Sea Wash (#e1ecf6) halo.
- **Do** keep the wordmark as plain text in Ink; it is the only branding on the page.

### Don't:
- **Don't** colour bars by position or rank; a ranked chart is one colour.
- **Don't** give a shipping line rose or an airline sea blue.
- **Don't** draw bars, buttons or nodes in near-black ink.
- **Don't** float panels as shadowed cards on grey.
- **Don't** load fonts or libraries from a CDN; the server is offline.
- **Don't** use text characters (×, ✓, →) as icons; draw them.
- **Don't** set labels in uppercase with letter-spacing.
