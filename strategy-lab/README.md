# Strategy Lab — EMA Pullback v0.1

The website uses Pyodide in a dedicated module Web Worker, not a server-side arbitrary-code executor. Only committed, reviewed Python modules are loaded; browser inputs are JSON parameters. Authenticated users download the existing private Supabase ES history, verified against its raw SHA-256. CSV and CSV.GZ uploads are also supported. Uploaded data and saved runs remain browser-local (up to five saved runs, subject to storage quota).

## Native Python
Python 3.10+; standard library only. From this directory:

```sh
python -m unittest -v tests
python runner.py /path/to/history.csv.gz result.json dataset-params.json
```

Input columns: `datetime_et,open,high,low,close,volume` with minute-open NY local timestamps. Alternatively an offset-aware `timestamp` or `datetime`. Sort chronologically by NY local time. Conflicting duplicate RTH minutes and incomplete sessions are excluded; missing bars are not synthesized. `dataset-params.json` includes 24 observed contiguous shorter sessions, NOT an independently verified CME calendar. Override dates/close times after checking the exchange schedule. The historical CSV is not included in the ZIP. `MES` is an ES-price proxy with MES contract multiplier, not observed MES execution data.

`runner.py` is the data/EMA/strategy adapter, `strategy.py` defines the independent closed-bar signal state machine, and `engine.py` defines position/execution/target management. To add a trusted strategy implement the same `bar`, `fill`, `reset`, `side` interface and register in `STRATEGIES`; extend the UI parameters and validation as needed. No arbitrary Python execution endpoint. Signal time is bar-open and signal_close is the first eligible time. Entry/exit/target events have one-minute timestamp precision. Positions cannot cross the session end. Integer contract sizing uses planned risk; actual fill risk and any budget overrun are recorded. Normalized mode permits fractional contracts for research, based on planned risk. Default fee/slippage is zero because no actual schedule was supplied. Initial R is net P&L / fill-based initial risk. Actual R is net P&L / maximum observed/modelled adverse excursion, excluding zero/small risk; the numerator includes fees, and stop slippage may affect adverse excursion. PF uses net winners/losses. Drawdown is closed-trade equity only. Intrabar OHLC simulation checks O-H-L-C and O-L-H-C; conservative/optimistic select locally lower/higher net or marked P&L with risk tie-breaker, not global mathematical extrema. Ambiguous execution and excursion are separate flags. No real tick path, depth, latency, queue or liquidity is known.

One-factor optimization selects only development results with >=20 trades, then tests that selected value on chronological OOS. Walk-forward accepts explicit nonoverlapping OOS windows. This is not a comprehensive grid or formal multiple-testing correction. Monte Carlo IID resampling ignores serial dependence; not a forecast. Data quality session selection is a retrospective sample filter, not a tradable rule.

## Browser integration
Use `/strategy-lab/` after deployment. The trade chart supports 1m/5m review; Replay link launches a separate preview state at the minute before entry for shared data. The UI saves research runs locally and exports CSV/JSON. The underlying Python and JavaScript syntax have been tested; Chromium navigation was blocked by the execution environment, so production CDN, authentication, UI, and Supabase integration need live verification. Parquet browser upload, independent tick feed, full native admin code editor, advanced chart interaction, cross-device persistence, scaling and generalized multi-strategy orders are not implemented. This is an initial research version, not a production-grade execution engine.
