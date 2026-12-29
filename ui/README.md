# Polylolz local interface

The UI reuses the actual original Polylolz components (HTML, CSS and JavaScript) for the catalogue, market detail, chart, book, evidence, map, investigation, rule, graph and Weather Lab. Its data adapter is entirely synthetic. The original account, wallet, live collectors, private agent delivery and real order routes are not shipped. The server serves an explicit local asset list and the original published paper-engine module. Browser connection policy blocks all network requests.

```sh
# from the repository root
node ui/server.mjs
# Open http://127.0.0.1:4173/polylolz/
node --test
```

All default tests use Node's standard library. To run the optional desktop/mobile browser test, install the Playwright development dependency locally and its Chromium binary, then run:

```sh
npm install --no-save playwright
npx playwright install chromium
node ui/browser-check.mjs
```

The check opens a loopback server and fresh browser profiles at widths 1440 and 390. It exercises the market search, bookmarking, catalogue replay, chart/book, local report, map and event, evidence review, investigation, rule, counterfactual, graph filter, alert acknowledgement, research query and weather station/history. It rejects external requests and fails on uncaught browser errors. No real accounts or network data are needed.

The example reports are prepared content, not responses from a connected model. The replay in Intelligence → Simulation runs the same open-source paper engine as the CLI example; it changes only one fictional interpretation. Local mutable examples (such as bookmarks and acknowledgements) are session state; they are not synced anywhere.

Some controls belonging to the original hosted application, such as creating persistent monitoring subscriptions or collecting additional external sources, have no demo backend and return a clear explanation instead. Do not treat those controls as enabled services. A source publication link, when displayed, is provenance only.

To use the demo with a personal Dot or another agent, see [the optional MCP bridge](../mcp/README.md).

Third-party notices: [geo-vendor-LICENSE.txt](public/geo-vendor-LICENSE.txt). The included basemap is Natural Earth public domain data. No historical provider dataset or private archive is distributed.
