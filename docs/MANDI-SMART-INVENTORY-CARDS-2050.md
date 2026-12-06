# MANDI Smart Inventory Cards 2050
Status: approved requirements for staged development; NOT an implementation or release acceptance.
P0 media stability gate remains mandatory before further feature implementation.

## 1. Layout engine
Small, medium, large and custom card sizes; responsive minimum width, user preferred column count limited by readable available width. Equal dimensions within the selected mode where feasible without truncating balances. Image top or side, aspect-preserving, placeholder, additional gallery and zoom through authorized native routes.
Modes: illustrated cards, horizontal cards, concise cards, detailed list, dense list and original accounting table. Preserve search/filter state and scroll wherever applicable.

## 2. Configurable content
Identity: name, code, barcode, category, unit, status, preferred supplier only if authoritative.
Stock: available, physical, owned, reserved, awaiting delivery, awaiting receipt, reorder threshold and selected warehouse balance only where supported by native engine. Never invent or recalculate accounting semantics in the browser.
Optional finance: purchase price, last purchase, average cost, sale price, inventory value and margin only when authoritative and permitted. Do not fetch hidden financial fields unnecessarily.
Actions: native view/edit/movements/warehouse/gallery, favorites, concise action menu. Preserve all native authorization, including observer restrictions.

## 3. Settings
Display settings button; size, image height, font size, information density, gap, preferred columns, photo position, visible fields and ordering. Live preview, explicit save, cancel, reset defaults, multiple named profiles.
Persist per authenticated user AND business independently across restarts and updates, offline, no external paid storage. Do not use an unscoped browser storage key as a substitute. No accounting data in preference records.
Profiles: warehouse keeper, purchasing, accounting, visual, compact, management. Offer only implemented fields and permissions.

## 4. Status and filtering
Natural green, low amber, out red, negative distinct accounting warning, inactive gray, stagnant only with actual movement evidence, balance discrepancies reviewable. Text/icon as well as color.
Global server-side search and filters for category, warehouse, supplier, unit, status, photo availability and favorites, as supported. Sort name, code, available, physical, value, purchase price, last movement and operational priority only with authoritative data and permission. No entire database sent to browser.
Side drawer retains native actions and restores scroll/search/filters after closing.

## 5. Performance and security
Lazy loading; prepared previews; no repeated decode on GET; bounded page sizes and concurrency; batched native balance queries; no unnecessary hidden-field queries; no heavy dependencies or paid services. Preserve current 405 synthetic items, images, and all business records. Never use real accounting data in Codespaces. Mandatory existing SEC and P0 gates.
Test 405/1000/10000 synthetic items, concurrent image/search/accounting operations, resource usage, upgrade and recovery. RTL, 1366x768/1920x1080/2560x1440 at 80/100/125/150% zoom. No balance or unit clipping, distorted images, overlapping controls, or unnecessary whitespace. Preserve MANDI ERP Design System 2050.

## 6. Ordered delivery
0. Close P0 with actual evidence; existing independent regressions passed but shared workload, JPEG preview and live verification not yet accepted.
1. Card geometry and dimensions.
2. Layout modes.
3. Customization controls with live preview.
4. Per-user/per-business persistence.
5. Operational presets.
6. Global filters and sorting.
7. Performance, accessibility, permissions and visual tests.
8. Owner review of actual running preview.
Use MANDI Live Development; CSS/JS-only changes use hot reload where supported; no executable per change, no unnecessary builds. Do not implement all future capabilities in one batch. Record actual commit and test evidence; never mark planned features as implemented.

## Refined architecture and resume register (2026-12-06)
Within INV-01, retain these dependency-ordered IDs; no new release numbering:
| ID | Scope | Actual status at this checkpoint |
|---|---|---|
| CARD-01 | Adaptive Card Architecture: reusable image, identity, stock, action modules; central tokens; RTL/LTR, no clipping | Existing visual candidate not accepted; blocked by P0 |
| CARD-02 | Smart Card Sizing: 180/220/260/320/380 px reference, custom/auto; width/height/photo/font/gap/padding/density/preferred columns | Pending |
| CARD-03 | Adaptive View Engine: gallery, vertical, horizontal, concise, high-density, photo list, detailed list, native table; shared data and state | Pending |
| CARD-04 | Display Studio: live preview, safe ordering, image fit and position, optional fields, apply/cancel/reset/copy/delete named profile | Pending |
| CARD-05 | Intelligent Card Content: authoritative image/identity/stock/financial/actions modules; units and essential warnings cannot be hidden | Pending |
| CARD-06 | Context-Aware Cards: actual warnings, reorder shortage, differences, missing data; future explainable local predictions only with verified inputs | Pending |
| CARD-07 | Smart Presets: warehouse, purchasing, accounting, restaurant manager, stocktake, photo, dense, custom | Pending |
| CARD-08 | Persistent Preferences: versioned, independent user/business, offline, survives updates | Pending |
| CARD-09 | Smart Discovery: global server search/filter/sort, saved filters, accurate page/company totals | Existing limited search and pagination, not accepted |
| CARD-10 | Item Command Center: authorized native details on demand, restore scroll and filters | Existing limited drawer, not accepted |
| CARD-11 | Performance Engine: shared ledger projections, bounded cache, cancel stale search, lazy prepared previews, 405/1000/10000 measurements | Pending |
| CARD-12 | Quality Gate: actual visual, accounting, technical, permissions, independent company tests and owner acceptance | Pending |
Resume point: P0. Run 47590160381 passed build/gallery/ledger; new mixed native business media+ledger regression and read-path benchmark added in this change, awaiting run evidence. JPEG thumbnails and actual private Codespaces upload stability remain open. Existing visual and pagination changes are unaccepted candidates, not CARD-01 completion.
Per-stage report: work actually done, what is testable, running commit (not merely pushed), evidence, owner review/acceptance. No estimated percentage. Retain private port 15994, last known good, incremental builds, no full installer per edit, no real cloud accounting data, no paid services, SEC-01..12, no private signing keys on GitHub.
