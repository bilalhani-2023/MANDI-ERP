# MANDI ERP — OMEGA V5.0
## Evidence-Driven Corrective Engineering and Controlled Execution

The attached screenshots demonstrate the actual results of your previous inventory development work.

The current implementation does not yet demonstrate the functional depth required by the MANDI INVENTORY OMEGA master specification.

You have introduced several preliminary interface improvements, visual item cards, a simplified centralized item card, and basic unit configuration. However, these changes alone do not establish complete inventory functionality.

Your task is to correct the implementation strategy and systematically complete the actual Inventory Items module.

Do not produce another general audit or another master specification.

Begin modifying the actual source code.

## 1. Preserve the complete original scope

Retain all 32 inventory development modules and every applicable individual requirement from the previous master specifications.

The previously reported 758 requirements must be reconciled against the original specifications.

Do not remove, simplify, forget, or silently postpone mandatory requirements.

Maintain a permanent, machine-readable requirements register.

Every atomic requirement must have:

- Unique identifier.
- Original specification.
- Implementation reference.
- Dependencies.
- Required acceptance tests.
- Actual verification evidence.
- Release eligibility.

Do not mistake requirement registration for implementation.

## 2. Correct the defects demonstrated by the screenshots

Investigate and resolve the following issues directly within the actual application.

### Inventory availability

The current sales invoice interface displays availability based on company-wide owned inventory.

Implement correct operational availability validation based on the selected source warehouse, eligible physical inventory, active reservations, outstanding delivery commitments, and batch eligibility.

Preserve the original accounting distinction between ownership and physical possession.

Do not silently redefine native Manager.io quantity fields.

Provide a separate clearly defined operational availability field where necessary.

### Zero-stock item selection

The screenshots show an item with zero inventory in the item selector.

Verify whether this item can actually be selected.

For consuming or reserving transactions, unavailable items must be disabled or excluded according to a consistent user interface policy.

If displayed, show a clear unavailable status.

Do not permit adding an item with zero eligible stock.

Do not block purchasing or receiving transactions merely because an item has zero existing stock.

### Repeated inventory lines

Prevent exceeding inventory availability through multiple transaction lines.

If an item has 10 available units and 10 units have already been entered, prevent another consuming line for that item.

Aggregate quantities across all relevant lines and converted measurement units.

### Warehouse-specific reservations

The current item card explicitly indicates that warehouse balances do not allocate reservations by warehouse.

Implement warehouse-specific reservation allocation and operational availability.

Do not allow inventory available in another warehouse to authorize an invalid transaction.

### Native item categories

Replace reliance on a simple Category custom text field with a proper inventory category architecture.

Implement:

- Unique category identifiers.
- Main categories.
- Subcategories.
- Hierarchical relationships.
- Category images.
- Category icons.
- Category-based filtering.
- Category-level configuration defaults.
- Category assignment during item creation.
- Safe category editing and archiving.

Preserve existing category data through controlled migration.

### Item image management

Allow authorized users to manage item images directly within the item creation and editing workflow.

Implement image upload, replacement, removal, preview, thumbnail generation, and multiple images.

Do not require unnecessary navigation after saving an item.

### Arabic localization

Remove visible technical identifiers such as MandiPreferredSupplier from Arabic user interfaces, reports, and printed documents.

Use appropriate Arabic business terminology.

Keep technical identifiers internal.

### Inventory searching and filtering

Ensure searches, classifications, filters, counts, and summary indicators operate on the intended complete inventory dataset, not merely the currently loaded page.

Maintain efficient pagination or virtualization.

Avoid inaccurate summary counts.

## 3. Mandatory development packages

Execute the following packages in dependency-aware order.

PACKAGE 01 — Inventory core integrity

- Native quantity definitions.
- Physical inventory.
- Accounting ownership.
- Operational availability.
- Warehouse-specific balances.
- Negative inventory prevention.
- Repeated-line validation.
- Transaction integrity.
- Concurrent transaction protection.
- Historical transaction validation.

PACKAGE 02 — Advanced item master

- Item identity.
- SKU.
- Arabic and English names.
- Product attributes.
- Brands.
- Manufacturers.
- Country of origin.
- Item lifecycle.
- Item types.
- Duplicate prevention.
- Custom fields.

PACKAGE 03 — Categories and digital assets

- Hierarchical categories.
- Images.
- Attachments.
- Category icons.
- Search.
- Filtering.
- Data migration.

PACKAGE 04 — Units and packaging

- Base units.
- Alternative units.
- Purchase units.
- Sales units.
- Production units.
- Issuance units.
- Composite packaging.
- Variable-weight products.
- Historical conversion preservation.
- Quantity and cost conversions.

PACKAGE 05 — Barcode, QR and labels

- Multiple barcodes.
- Packaging-specific barcodes.
- Barcode generation.
- Barcode scanning.
- QR generation.
- QR scanning.
- Batch identifiers.
- Label templates.
- Individual printing.
- Bulk printing.
- PDF export.
- Actual encoding and decoding tests.

PACKAGE 06 — Multi-warehouse reservations

- Warehouse-specific reservations.
- Customer reservations.
- Sales representative reservations.
- Production reservations.
- Partial fulfillment.
- Cancellation.
- Expiration.
- Automatic release.
- Duplicate commitment prevention.

PACKAGE 07 — Batch and expiration intelligence

- Batch numbers.
- Serial numbers.
- Production dates.
- Expiration dates.
- Best-before dates.
- Remaining shelf-life days.
- Minimum shelf-life policies.
- FEFO.
- FIFO physical picking.
- Expired stock blocking.
- Quarantine.
- Batch traceability.

PACKAGE 08 — Opened packages and quality

- Opened-package tracking.
- Opening date and time.
- Remaining quantity.
- Expiration after opening.
- Package-specific QR.
- Storage conditions.
- Temperature requirements.
- Quality states.
- Rejection and quarantine controls.

PACKAGE 09 — Suppliers, prices and costs

- Multiple suppliers.
- Supplier-specific packaging.
- Supplier-specific prices.
- Purchase price history.
- Sales price history.
- Last purchase price.
- Accounting inventory cost.
- Landed cost.
- Selling price configurations.
- Price comparison.
- Financial reconciliation.

PACKAGE 10 — Replenishment intelligence

- Minimum stock.
- Maximum stock.
- Desired stock.
- Safety stock.
- Reorder point.
- Supplier lead time.
- Warehouse-specific stock policies.
- Recommended purchase quantities.
- Incoming purchase commitments.

PACKAGE 11 — Consumption and alerts

- Average daily consumption.
- Weekly and monthly consumption.
- Inventory coverage days.
- Expected stockout date.
- Recommended reorder date.
- Expiration alerts.
- Low-stock alerts.
- Overstock alerts.
- Abnormal consumption.
- Slow-moving stock.
- ABC and XYZ classifications.

PACKAGE 12 — Item 360 and inventory interface

- Advanced item editing.
- Centralized item workspace.
- Professional table view.
- Compact table view.
- Visual card view.
- Warehouse filtering.
- Global searching.
- Configurable columns.
- Quantity drill-down.
- Batch history.
- Item movements.
- Supplier information.
- Cost information.
- Alerts.
- Operational actions.

PACKAGE 13 — Data quality and administration

- Bulk import and export.
- Bulk modifications.
- Data validation.
- Duplicate detection.
- Data quality inspection.
- Permissions.
- Audit history.
- Safe migration.
- Backward compatibility.

PACKAGE 14 — Final integration and release verification

- Complete transaction integration.
- Accounting reconciliation.
- Regression testing.
- Performance optimization.
- Database integrity.
- Backup and recovery.
- Update verification.
- Release packaging.

The package names are organizational groups, not replacements for the complete original requirements.

Every previously specified in-scope requirement must be mapped to a package.

## 4. Feature-by-feature execution algorithm

For every package:

1. Select the next unresolved requirement.
2. Inspect the relevant existing source code.
3. Define its exact acceptance criteria.
4. Create or identify the required executable tests.
5. Implement the actual functionality.
6. Integrate it with the existing application.
7. Build the affected components.
8. Execute the tests.
9. Diagnose every failure.
10. Correct the root cause.
11. Rebuild.
12. Retest.
13. Verify accounting integrity.
14. Verify existing functionality.
15. Record actual evidence.
16. Continue with the next requirement.

Do not terminate execution after producing a plan.

Do not terminate execution after creating a requirements register.

Do not terminate execution merely because source code has been written.

Continue to the next executable requirement within the available execution environment.

## 5. Real mandatory inventory tests

Use isolated test databases.

### Test A — Basic negative inventory

Receive 10 units.

Attempt to sell 11 units.

Expected result: rejection without any invalid stock or accounting change.

### Test B — Zero inventory

Create an item with zero available stock.

Attempt to select it in a consuming transaction.

Expected result: selection prevented.

Then receive inventory for the same item.

Expected result: valid receiving remains possible.

### Test C — Duplicate transaction lines

Receive 10 units.

Enter 6 units on the first line and 5 units on the second line.

Expected result: excess quantity prevented.

### Test D — Multiple warehouses

Warehouse A: 10 units.

Warehouse B: 0 units.

Attempt to issue one unit from warehouse B.

Expected result: rejection.

### Test E — Reserved inventory

Physical inventory: 100 units.

Active reservation: 30 units.

Available inventory: 70 units.

Attempt an unrelated sale of 71 units.

Expected result: rejection.

Fulfill 10 units from the existing reservation.

Expected result:

Physical inventory: 90.

Remaining reservation: 20.

Available inventory: 70.

No double deduction.

### Test F — Unit conversion

Receive one carton containing 100 pieces.

Issue 25 pieces.

Expected remaining quantity: 75 pieces.

Verify economic value and accounting consistency.

### Test G — Expiration

Create a valid batch and an expired batch.

Attempt ordinary consumption of the expired batch.

Expected result: rejection.

Verify that the valid batch remains available.

### Test H — Item persistence

Create and configure an item with categories, images, units, barcode, and item policies.

Restart the application.

Verify that every saved configuration remains intact.

### Test I — Financial reconciliation

Verify inventory ownership, physical balances, valuation, General Ledger, and Cost of Goods Sold.

Verify that reservations and internal transfers do not create incorrect accounting effects.

### Test J — Concurrency

Execute simultaneous transactions requesting more inventory than collectively available.

Expected result: excess consumption rejected atomically.

### Test K — Historical modifications

Attempt to delete or modify a historical purchasing transaction in a way that causes subsequent negative inventory.

Expected result: rejection or an appropriately controlled accounting correction workflow.

### Test L — Regression

Execute all existing applicable inventory and accounting tests.

Do not weaken or delete tests merely to obtain a successful test report.

These tests supplement the original master acceptance criteria. They do not replace them.

## 6. Mandatory interface quality requirements

Preserve Manager.io's familiar professional accounting environment.

Improve the existing interface rather than attaching disconnected screens.

The inventory list must provide:

- Clear item images.
- Item names.
- Item codes.
- Categories.
- Packaging information.
- Available quantity.
- Warehouse filtering.
- Stock status.
- Stock coverage days.
- Expiration indicators.

Use progressive disclosure.

Do not display every technical field simultaneously.

The item edit page must organize its fields into meaningful sections:

- Basic information.
- Images and attachments.
- Classification.
- Units and packaging.
- Barcode and QR.
- Stock policies.
- Batch and expiration policies.
- Supplier information.
- Pricing.
- Quality and storage.
- Accounting settings.

The Item 360 page must be a functional centralized workspace, not merely a small decorative summary card above the original document.

Every relevant quantity and analytical indicator must connect to actual supporting records.

## 7. Strict prohibition against superficial implementation

Do not treat any of the following as complete implementation:

- Adding a button without functional integration.
- Adding a database field without operational behavior.
- Adding a custom field instead of implementing the required subsystem.
- Displaying a calculated value that is not reconciled with actual transactions.
- Adding a visual interface without authoritative backend validation.
- Creating a test without executing it.
- Compiling without testing.
- Passing isolated tests while the actual interface remains defective.
- Recording a requirement as completed without evidence.

Do not use generic incomplete-status statements as a substitute for engineering work.

Keep internal progress records accurate.

When a genuine blocker exists, identify its exact cause, attempt feasible repairs, and preserve the executable checkpoint.

## 8. Automated package acceptance gate

Before approving a package, verify:

- Every included mandatory requirement has an implementation reference.
- Every included mandatory requirement has applicable acceptance tests.
- Every mandatory test has actually executed successfully.
- All relevant regression tests have passed.
- No known package-blocking defects remain.
- Data persistence is verified.
- Accounting effects are verified.
- User permissions are enforced.

Do not approve the final inventory release until all mandatory packages satisfy their applicable acceptance gates.

Do not redefine the scope to conceal omissions.

## 9. Permanent development continuity

Maintain persistent project records:

- MANDI-REQUIREMENTS-REGISTER.json
- MANDI-PACKAGE-STATE.json
- MANDI-TEST-MATRIX.json
- MANDI-TEST-RESULTS.json
- MANDI-DEVELOPMENT-STATE.json
- MANDI-CHANGELOG.md
- MANDI-RELEASE-MANIFEST.json

At the end of each execution session, save:

- Current source revision.
- Active development package.
- Active requirement identifier.
- Last verified requirement.
- Actual tests executed.
- Unresolved defects.
- Exact next executable action.

When I say CONTINUE, resume from the saved next executable action.

Do not restart the audit.

Do not regenerate the entire plan.

Do not ask me which module to develop next.

Follow the verified dependency-aware execution order.

## 10. Delivery discipline

Use internal development checkpoints and commits.

Do not send a new operational update package merely because a few files have changed.

Deliver a package-level or consolidated release only when its declared scope has passed verification.

Never represent an unfinished full-scope inventory upgrade as complete.

Do not claim access to unavailable tools, my Windows computer, or nonexistent execution environments.

Do not fabricate tests, compilation results, or release packages.

Preserve my existing workspace and all business data.

## FINAL EXECUTION ORDER

Start with PACKAGE 01 immediately.

Do not respond with another inventory assessment.

Do not rewrite this prompt.

Do not generate an HTML prototype.

Inspect the existing source code, implement the first unresolved requirement, execute its tests, correct any defects, and continue systematically.

Preserve all previous mandatory inventory requirements.

Your success is determined by actual source modifications, working application behavior, accounting consistency, and reproducible verification evidence.

The primary deliverable is functioning software, not a development report.

EXECUTE → TEST → FIX → VERIFY → CONTINUE.

Respond to the user in Arabic. Keep source code and technical identifiers in English.