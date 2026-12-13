# Journal Performance Terminal upgrade

## Scope
Adds scoped journal-only CSS, SVG navigation, sticky desktop sidebar and top bar, wider review drawer, responsive metric cards and a new Performance Terminal (overview, What-If, grouped strategy comparison, quality, risk, monthly review, manual Prop Firm calculator). Existing navigation, authenticated data loading, CRUD and RLS policies remain in place. No database migration, no new external runtime dependencies, no automatic video/history or API loading for the terminal. It analyzes the trades already loaded by the existing journal. Existing account definitions remain browser-local; backend default query limits are unchanged.

## Data and semantics
- New metrics use only closed rows with a finite recorded R or USD value; missing values are excluded and coverage shown. Win rate is the sign of recorded R in the terminal, including BE in the denominator. Original legacy dashboard/analytics remain available and use their existing conventions. R drawdown and sequences are based on recorded date/time order, not broker execution order when timestamps tie. Multi-tag group memberships overlap.
- What-If is descriptive filtering of past trades, not counterfactual execution. Quality is the equal-weight mean of four complete 1–10 self-ratings, not a prediction.
- Optional tradeLow/tradeHigh are manual extrema during the actual open position. MAE/MFE in units of initial price risk require valid Entry and initial SL; no history download, no extrapolation from bar high/low or P&L. Existing JSON records remain compatible. Price ladder displays recorded levels, not a reconstructed historical chart.
- 500 deterministic independent bootstrap paths (minimum 30 observed R values), user-selectable horizon and drawdown threshold; not a true risk-of-ruin estimate. Prop Firm calculator uses manually entered current balances and limits, not firm-specific live rules or automated compliance.
- CSV export is user initiated (disabled in read-only mode); no broker import, no screenshots. Daily report stores optional pre-market checklist, missed setup count/notes using existing JSON. Economic Calendar is an outbound link, not integrated live feed or news correlation.
- Opt-in ES/MES day link opens existing ES history in isolated journal-preview state, RTH and 5-minute frame; no automatic request on journal load. MES is a reference to ES, not exact MES execution data. Date-only, no assumption about stored time zone. Missing dates give an explicit message; no unrelated day selected. Existing replay engine and strategy algorithms unchanged.
- User data stays in existing Supabase tables; no new tables or storage buckets. Existing auth/write/read-only guards remain. New terminal does not export from admin read-only view.

## Verification
Math test executed against the committed pure analytics module: 26 assertions passed. Added offline Chromium fixture checks at 1920/1440/1024/768/390/360, all tabs, read-only UI, scenario and simulation, review link and console errors. GitHub workflow uses Ubuntu 24.04 and pinned Playwright. Browser test results are pending; fixture tests do not establish production RLS, actual mobile Safari, chart replay or Lighthouse performance.

## Before merge
Review checks and staging UI. Test a real student account (new/edit trade including optional extrema, daily report/checklist save and reload, old annotations, filtered export, settings, playbook, admin read-only). Verify ES date handoff, missing date handling, normal Replay/Research and Strategy Lab. Compare Network before/after; no external calls from analytics module. Verify no unexpected Storage traffic. Actual Lighthouse and real-device tests pending.

## Not included
Broker CSV import/reconciliation; live calendar/news data provider (licensing/API and timezones); automatic MAE/MFE from historical intratrade prices; multi-fill scaling/commission execution model; full automatic prop-firm rules and payouts; draggable/persistent dashboard layouts; PDF reports and standalone missed-trade registry. These need separate validation and cannot be claimed complete by this PR.
