# Visual Backtest / Trade Inspector

Open Strategy Lab, run a backtest with the shared Academy ES data, and choose **Visual Backtest** or click a trade. The existing Bar Replay canvas is used, including its zoom, pan, drawing tools and timeframe controls. The navigator, event timeline, split execution chart and saved-run comparison are optional panels.

- Visual data comes from Python capture logs, not a second frontend strategy calculation. Entry, exit, MAE, target history and event availability are captured at execution.
- Inspect mode permits full history and future context; automatic replay shows recorded events only as their minute becomes available. Manual comparison hides the algorithm until the session ends and clears the reveal on rewind. Each replay uses isolated state.
- The initial replay cursor aims for 50 signal bars before entry, within that trade's RTH session. Previous sessions provide context. Intraminute events retain simulated ordering; these are not observed ticks.
- Save runs to compare up to four other configurations with the same dataset. Matching uses instrument, signal, side, entry timestamp and entry price. A missing match is explicitly indicated.
- The split view reuses the replay canvas for both timeframes and synchronizes time focus and visible span.
- Current scope: shared ES RTH data (09:30–16:00 NY; existing MES price proxy). CSV uploads and incompatible session settings are rejected for visual inspection. Old saved results without capture logs must be rerun. Saved runs are local to the authenticated owner's browser, in IndexedDB; no cloud sync or Supabase migration.
- This branch is based on the management-audit PR #63; visual capture adds no additional entry, stop or target-management rules.

## Verification

38 native Python tests passed. For the shared history (1,060,183 minute rows), capture on/off returned identical ordinary results in both path and next-open timing modes (313 trades each; net $1,375 and $4,512.50 respectively, conservative, zero costs). Entry, exit, target updates and MAE reconciliation passed for every trade. 45 mocked replay/controller checks, 6 result handoff checks and 11 targeted comparison/viewport checks passed. Browser navigation was blocked by the execution environment; live browser rendering, authentication, deployment, touch usability and FPS remain unverified.
