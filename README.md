# Polylolz

**A research desk for a world that changes while you ask questions.**

Polylolz started with a deceptively simple problem: an AI agent analyses a prediction market, you challenge its conclusion, and the answer changes. Did your objection actually change its reasoning, or did the underlying market, rules, prices or evidence change in the meantime?

We built an environment that makes those distinctions visible. It brings together market exploration, public-world intelligence, attributed evidence, investigation workflows, relationship graphs, forecasting experiments, weather observations and replayable decision scenarios. The goal is to make the reasoning behind an uncertain decision reproducible, inspectable and challengeable.

![The original Polylolz Intelligence workspace showing observations, a map and source coverage](world-map.jpg)

The original application grew far beyond a command-line simulator. **This repository includes the open-source offline research notebook and simulator, and an autonomous demonstration of the original frontend.** The live hosted services remain separate. Every demo market, quote, observation, forecast and example report in the new UI is synthetic; they are not current real markets, evidence of forecasting skill, or financial advice.

## Explore the interface

```sh
git clone https://github.com/kinmadebusiness/polylolz.git
cd polylolz
node ui/server.mjs
```

Open **http://127.0.0.1:4173/polylolz/** in a browser. Use Node.js 24.15+ (the original notebook also requires this). No package installation, API key, account or Internet connection is needed once the source has been downloaded. The demo server binds only to loopback; all demo data lives in the browser module, and a restrictive Content Security Policy prohibits network connections. No wallet or order-submission code is shipped in this UI.

Start on the market catalogue. Open a market and explore its history, outcomes, rules and synthetic book; then choose **Intelligence** to explore the map, evidence, investigations, rules, simulation, graph, alerts, search, predictions and Weather Lab. The same visual components from the original application are retained rather than replaced by screenshots or mockups.

## What Polylolz does

### 1. Market research workspace

The original market workspace collects market metadata and groups contracts into events. A reader can move across categories, filter and search, compare multiple contracts, bookmark markets, inspect individual outcomes and open their dated price history.

- **Market catalogue and event hierarchy**: distinguish a broad question from its separate resolution conditions, with category, volume, liquidity and observation time.
- **Outcome-aligned chart**: changing an outcome changes the associated series; event comparison preserves each contract’s own identity.
- **Book and depth**: inspect bid, ask, spread, visible quantities and timing separately from the catalogue’s reference price.
- **Rules and provenance**: see the exact question, original rule, clarifications and resolution source. Do not equate price, probability, liquidity or executable depth.
- **Research assistant panel**: review a report and ask follow-up questions about the same selection, with separate saved history. The public UI provides clearly marked example reports, not a connected agent.
- **Responsive workspace**: same market research on desktop and mobile, with tabbed navigation and contextual panels.

The original hosted workspace also had live-market views, account integrations and manually controlled transaction-related features. Those private capabilities and all real order execution are outside this open-source demonstration.

### 2. World intelligence and observation history

![Original Intelligence dashboard with public-source collection status](intelligence.jpg)

Intelligence is a separate layer of the product. Instead of assuming that a market price tells us what happened in the world, it examines underlying observations.

- Interactive geographic map using local Natural Earth geometry, zooming, clustering and region/category filters.
- Observation feed with source attribution, publication and reception time, geographic precision, event details and original source references.
- Source coverage and collector-health display, explicit revisions, last-seen timestamps and missing-information states.
- As-of views separate when an event happened from when Polylolz could actually know it. A newly discovered old observation is not automatically new source activity.
- Explicit observation selection and links into related investigations and the graph.

The original workspace had retained 3,659 observations from seven enabled public sources when the published screenshot was captured. Those observations were not 3,659 trading opportunities. The hosted source adapters and their continuous collection are not part of this demo. The frontend is fully local and demonstrates the same interactions on an invented corpus.

### 3. Evidence, investigations and research

The knowledge desk organises documents into research dossiers. Each document is dated, attributed to its origin, versioned and linked to claims. A source may state an objective without proving the objective has been reached. The dossier lets an investigator examine the difference rather than treating a statement as a verified outcome.

- Documents, assertions, source rights and collection records.
- Entity and as-of filters, linked proof excerpts and relation paths.
- Saved investigation questions, alternative hypotheses, supporting and contradicting evidence, unknowns and conclusions.
- Research across documents, topics, geographic observations, entities and rule versions.
- Preparing an investigation from the exact observation version selected on the map.
- In the complete application, an agent could receive the question and return a structured, evidence-linked report. In the public demo, a prewritten example illustrates the representation without invoking an AI service.

### 4. Relationship graph and alerts

![Original evidence-linked relationship graph](graph.jpg)

The graph connects entities, institutions, events and claims without erasing where each link came from. A relation may be a documented reference, a declared connection or simply a possible match that requires review.

- Explore neighbours and evidence for a specific entity.
- Cross-reference geographic observations and source versions, then navigate to the corresponding dossier.
- Observe updates, cancellations and incoming observations through an internal alert inbox.
- Distinguish the version and time of a source publication from the time an alert was acknowledged.

The public version shows these workspaces and local examples. It does not create external watches, send notifications or start data collectors.

### 5. Rules, counterfactuals and paper replay

Rule interpretation is central to the original experiment. A slight wording difference can completely change what an event would imply under a specific contract.

Polylolz can preserve a fixed snapshot of rules, evidence, a book, fees, dates and notes, then consider a different assumption while holding the other information constant. The offline notebook in this repository makes this repeatable with no external service.

The engine walks the recorded synthetic depth, applies known costs and constraints, and refuses a simulated action when the required information is absent. It distinguishes estimates from documented settlement and keeps the original snapshot intact.

```sh
node demo.mjs
node --test
```

The example is intentionally fictional: a cancelled match, a fixed book and two different interpretations of the cancellation rule.

| Same frozen synthetic book | Assumed payout | Paper fills | What the example shows |
| --- | ---: | ---: | --- |
| Original interpretation | 0.50 | 1 | Sufficient eligible recorded depth |
| Stress case | 0.10 | 0 | No level clears the required margin |

These are hypothetical research inputs, not predicted probabilities or executable quotes. A paper fill does not demonstrate a real fill or profitability.

```js
import { Notebook } from './src/notebook.mjs';
import { example } from './demo.mjs';

const db = new Notebook();
try {
  db.capture('match', example);
  db.note('match', 'How much depends on the cancellation rule?');
  for (const assumedPayout of [0.50, 0.10]) {
    const { assessment, notes } = db.inspect('match', assumedPayout);
    console.log(notes[0], assumedPayout, assessment.status, assessment.reason);
  }
} finally {
  db.close();
}
```

### 6. Forecasting experiments

The original forecasting workspace records scenario definitions, resolution criteria, predicted probabilities, baseline references, forecast revisions and when each item was available. A resolved forecast can be evaluated against the reference with Brier score, logarithmic loss and calibration information. These are evaluation tools, not evidence that an untested method predicts well.

The demo illustrates the forecast table and historical context using synthetic entries. No live forecasts are produced.

### 7. Weather Lab and Weather Edge

Weather Lab grew out of the same question about timing: what information was available when a decision was made?

The original workspace compared weather-station observations, model predictions, archived market observations and recorded arrival times across Taipei, Tokyo, New York, Paris, London and Hong Kong. It tracked:

- Station-specific resolution conditions and temperature observations.
- Time of measurement, time of provider publication or reception, Polylolz receipt, and recorded decision time.
- Historical daily peaks and distributions, archived observations and forecast comparisons.
- Timeline replay with distinct measurement, archive and arrival clocks.
- Multiple research strategies and prospective paper-only experiments, with their decisions, abstentions, data age and missing inputs recorded separately.
- A forecast journal at fixed hours and coverage/calibration metrics.

The dedicated offline engine project is [Weather Edge](https://github.com/kinmadebusiness/weather-edge). This UI preserves the original Weather Lab components and presents a local, synthetic example of replay and forecast journaling; no real collector or market execution is included. Historical screenshots illustrate the wider original application and do not establish realized performance.

## The bigger idea

Polylolz is not just a market catalogue, an agent chat product or a simulation engine. It explores a more general infrastructure for examining claims and decisions over time:

1. Observe the world.
2. Keep the version and provenance of each observation.
3. Link the evidence to a question.
4. Save the exact state available when the question was answered.
5. Challenge an assumption on that unchanged state.
6. Replay, compare and examine what actually changed.

This is why the architecture has value beyond any one market: research teams could use similar patterns for policy analysis, scientific investigations, operational monitoring and analysis of AI decisions.

## Repository scope

| Included and runnable offline | Original hosted application, not included |
| --- | --- |
| Original interface components and a local synthetic demo adapter | Live market or external data collection services |
| Catalogue, charts, synthetic book, evidence, map and graph | Personal agent connection and credentials |
| Investigation/report examples, forecasts and weather views | Private databases, history, account and portfolio integration |
| Standalone research notebook and paper engine | Real orders, payments and transaction execution |
| Tests, startup guide and third-party notices | Hosted production infrastructure |

This is a researched prototype and a public experiment, not a promise of profit, current market data or financial advice. The open-source demo contains no real accounts, wallets, external API credentials, private logs, or automatic orders.

## Use Polylolz with your own Dot or MCP client

You can run the demo on a computer connected to your Dot, or use the optional, tested read-only MCP server with seven tools for browsing synthetic markets, evidence, replay and weather. It connects your own agent, not the original private agent. See [the complete Dot and MCP setup guide](mcp/README.md).

## Contributing

Try a local scenario, report a reproducible UI issue, improve accessibility or add a synthetic counterexample. Verify that changing a single assumption does not accidentally change the evidence available at the same instant. Tests should run using synthetic data, with no external account required.

- Notebook: [src/notebook.mjs](src/notebook.mjs)
- Paper engine: [src/paper-engine.mjs](src/paper-engine.mjs)
- Original UI extraction: [ui/](ui/)
- Test fixtures and new local adapter: [ui/public/demo-api.mjs](ui/public/demo-api.mjs)
- Project page: [Kinmade Lab](https://kinmadelab.com/projects/polylolz-a57dc2?lang=en)

Open source under [MIT](LICENSE), with the original notices for Leaflet, geographic data and local map dependencies retained in [ui/public/geo-vendor-LICENSE.txt](ui/public/geo-vendor-LICENSE.txt).

---

## En français

**Polylolz est un véritable poste de travail d'intelligence et de recherche assistée par IA.** Le point de départ : lorsqu'un agent analyse une question, le monde, les sources et les données de marché continuent d'évoluer. Comment savoir si sa réponse change à cause d'une objection ou parce que les informations ont changé entre-temps ?

Le projet a réuni dans une même application :

- **Marchés :** catalogue, événements, contrats distincts, recherche, favoris, comparaison, courbes par issue, carnet, prix et liquidité horodatés, règles de résolution et espace d'analyse.
- **Veille mondiale :** carte interactive, clusters, flux d'observations, catégories, zones, sources, révisions et heure de réception. La carte et le fil montrent des observations attribuées, pas des opportunités financières.
- **Preuves et enquêtes :** dossiers, documents versionnés, assertions, horodatage, sources, hypothèses contradictoires, questions ouvertes et rapports conservés.
- **Graphe et alertes :** liens entre acteurs, organismes, événements et éléments probants, avec consultation de l'origine du rapprochement et des versions associées.
- **Prévisions :** scénarios à critères de résolution explicites, hypothèses datées, comparaisons à une référence, révisions et évaluation documentée après résolution.
- **Rejeu et simulation :** carnet de recherche, conservation de l'instantané, confrontation de deux hypothèses sur les mêmes données et calcul papier, sans ordre réel.
- **Weather Lab / Weather Edge :** stations de six villes, prévisions, mesures, distributions de maxima, comparaison des horloges, rejeu historique, journal prospectif des observations et décisions fictives.

L'application complète hébergée disposait de collecteurs de données, d'un agent connecté et de composants d'intégration privés. Le dépôt public propose une **interface autonome issue de ces vrais composants**, avec données et rapports fictifs, ainsi que le moteur et le carnet hors ligne. Il ne contient pas les connexions aux comptes, le service agent personnel, la base privée, la collecte en direct ou l'exécution d'ordres.

Pour lancer l'interface : `node ui/server.mjs`, puis ouvrir `http://127.0.0.1:4173/polylolz/`. Pour rejouer l'expérience en ligne de commande : `node demo.mjs`. Aucun compte et aucune clé nécessaires.

Pour utiliser Polylolz avec ton propre Dot, relie ton ordinateur ou installe la passerelle MCP en lecture seule : [guide de connexion](mcp/README.md).

Le véritable enjeu est de conserver ce qu'un agent savait **à l'instant exact d'une décision**, de pouvoir retrouver ses preuves, contester son raisonnement et réévaluer une hypothèse sans introduire les informations du futur. C'est l'ambition de Polylolz.
