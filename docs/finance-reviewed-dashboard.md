# Reviewed Finance dashboard

The Dashboard separates reviewed cash operating profit, operational job float, approved-job gross-profit forecasts and bank balances. These are different measurements and must never be added together.

- **Cash operations:** count verified customer receipts after reversals, direct job costs plus commissions, and overhead. Exclude transfers, card repayments, holds, unknown amounts, personal use, rentals and other entities. Match split processor receipts to the job credit without counting both the gross settlement and net CRM entry. Match bank, Amex, supplier and CRM evidence without duplicating costs. Show financing, equipment, owner payroll and taxes outside operating profit. Don't label the result a closed QuickBooks P&L or spendable cash. Preserve the date cutoff and fixed/variable classifications; unknown classifications do not become zero.
- **Job forecast:** keep the existing BlackCat approved-worksheet budget feed. Approved contract less budgeted direct costs is whole-job projected gross profit, not cash remaining or invoice aging. Never add a signed amendment twice. Treat unresolved budgets as missing.
- **Float:** use BlackCat Payments across all Approved, Completed or Invoiced jobs, including zero-float jobs. Floor each job's paid job costs minus recorded receipts at zero, then sum. Include recorded submitted ACH and issued checks and eligible paid job expenses, but not unpaid bills, internal transfers, quotes or budget costs. No cross-job netting. Partial coverage must not be promoted to a company total.
- **Owner input:** the canonical list is the existing private Finance Review. Both the dashboard and the Needs your input tab open that same list; answers are not copied to a new database. The old reconciliation and evidence APIs remain intact for audit; the existing question generators must not compete with the owner queue on the dashboard.

## Snapshot input

The authenticated gateway reads versioned JSON from the server-only `FINANCE_REVIEWED_SNAPSHOT` setting. Nothing should put private financial data in Git, screenshots shared publicly, or Vite build variables. The route is session-protected, non-cacheable and read-only. No source account, payment, invoice or ledger is changed by rendering the dashboard. It shows reviewed-through dates and fails closed when there is no valid snapshot. Use integer cents and preserve the source dates. Keep an approved previous snapshot for rollback.

```json
{
  "version": 1,
  "cash": {
    "from": "2026-01-01", "through": "2026-12-11", "reviewedAt": "2026-12-12T15:00:00Z",
    "collectionsCents": 100000, "directCostsAndCommissionsCents": 40000,
    "fixedOverheadCents": 10000, "variableOverheadCents": 10000
  },
  "float": {
    "reviewedAt": "2026-12-12T15:00:00Z", "eligibleJobs": 1,
    "jobs": [{"number":"123","stage":"Approved","group":"Builder","receiptsCents":0,"paidCostsCents":5000}]
  }
}
```

The example is synthetic. Publish only a reconciled snapshot. This configuration is not a push feed; for automatic updates, connect the recurring finance review to a dedicated authorized snapshot publisher with freshness and read-back checks. Do not reuse an existing credential or work around the owner authentication on Finance Review. If the automatic handoff is not configured, do not advertise daily numbers as live.
