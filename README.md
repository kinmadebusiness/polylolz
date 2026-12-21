# Polylolz

**I built a research desk around Polymarket so I could ask an AI agent a second question about the exact same market.**

A market moves while you read the answer. Ask an agent “what changed your mind?” and you might be comparing two different prices, two different versions of the rules, or even two different contracts. I wanted to be able to tell which.

![Polylolz Intelligence showing an observation feed, a world map and coverage for seven public sources](world-map.jpg)

*The original Intelligence workspace. The map uses Natural Earth data. This repository contains the offline research notebook and paper execution engine behind the experiment. The screenshots document the wider application.*

[Run the experiment](#run-the-experiment) · [Agent workflow](#give-an-agent-a-bounded-question) · [Tests](test) · [Français](#en-français) · [MIT](LICENSE)

## From a world event to a question you can challenge

The original workspace put a market catalogue, an order book, a live feed and a research agent in the same place. In one session the agent compared three contracts from a set of twenty. I kept its report and asked a follow-up on the same three. The evidence was too thin to establish an advantage. The useful outcome was being able to inspect exactly where the case fell apart.

### 1. Find the event

The Intelligence screen below held **3,659 events from seven enabled sources** when captured. Those are events, not trading opportunities. The feed kept revisions, source timestamps and arrival times. A failed collection stayed visible. A new alert could be a correction to yesterday’s story.

![Watch desk showing source health for GOV.UK, Federal Register, USGS, GDACS, NASA EONET, Copernicus and NOAA/NWS](intelligence.jpg)

### 2. Follow the evidence

Take a government announcement about AI infrastructure. Is it a target for 2030, a maximum allocation, or computing capacity already in use? An agent needs the original wording and the date before it can compare that announcement to a resolution rule.

![The relationship graph links UK institutions and a public AI policy dossier to dated evidence](graph.jpg)

The prototype linked claims to sources, supported investigations and displayed related entities. The same question about timing led to a separate experiment on weather markets, [Weather Edge](https://github.com/kinmadebusiness/weather-edge).

### 3. Freeze the decision

This is the part you can run. Capture the rule, the evidence, an order book, fees and a clock together. Change one assumption. Check whether the paper decision survives.

## Run the experiment

Use **Node.js 24.15+**. No install or keys. All demo inputs are fictitious.

```sh
git clone https://github.com/kinmadebusiness/polylolz.git
cd polylolz
node demo.mjs
node --test
```

A fictional match is cancelled. The best ask is 0.20. The example rule allows a split settlement under specific conditions. What if the researcher's interpretation is wrong?

| Same frozen book | Assumed payout | Paper fills | What happened |
| --- | ---: | ---: | --- |
| Original interpretation | 0.50 | 1 | Enough eligible depth after costs |
| Stress case | 0.10 | 0 | No available level clears the required margin |

The second value is a stress test. Neither value is a predicted probability. A simulated fill says nothing about whether an actual order would have executed.

## Give an agent a bounded question

Start with a human-reviewed fixture. Let your agent propose a counterexample and pass only its numeric assumption to the notebook. This example runs as an ES module in the repository root.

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

A useful instruction for a research agent is *“Quote the rule that matters, name the assumption you would dispute and tell me what evidence could settle it. If the evidence is missing, say so.”* Keep source text separate from instructions. Give the agent no wallet or execution permissions.

- [Notebook](src/notebook.mjs) stores the original snapshot once. Each inspection starts from that snapshot. Pass a private SQLite file path to retain notes between sessions.
- [Paper engine](src/paper-engine.mjs) walks available depth, checks fees and exposure, and distinguishes an open position from a documented settlement. For a sequence of decisions, carry the returned trial forward.
- [Adversarial examples](test/paper-engine.test.mjs) cover stale books, duplicate signals, incomplete exits and a cheap first level that hides expensive depth.

## Why release it?

I’m French and based in France. I can’t open new positions on Polymarket from here. [France’s gambling regulator ordered the site blocked](https://anj.fr/node/4040). I decided to release the research code so others can experiment offline.

I still see a substantial commercial opportunity in giving research teams a shared, time-stamped record of what an agent saw, which evidence it trusted and what would change its conclusion. Imagine a team reviewing yesterday’s decisions without accidentally importing today’s news. That is the product I’d want to use.

The hosted interface, live data collectors, personal agent, account connections and order submission are outside this release. The example URLs are provenance labels. The code makes no network requests.

**A useful first contribution** would be a synthetic case in which two versions of a rule lead to different conclusions on the same book. Include the expected refusal and a test. Please keep private logs, real accounts and credentials out of issues and pull requests.

## En français

J’ai construit Polylolz pour travailler avec un agent sur des marchés de prédiction. La question qui m’intéressait venait après sa première réponse. Si je conteste une hypothèse, est-ce que l’agent peut reprendre les mêmes contrats, les mêmes sources et les mêmes prix ?

Depuis la France, je ne peux pas ouvrir de nouvelles positions sur Polymarket. [L’ANJ a ordonné le blocage du site](https://anj.fr/node/4039). J’ouvre donc le carnet et le simulateur sous licence MIT. Les captures montrent l’application d’origine. La version publique fonctionne hors ligne avec des exemples fictifs.

Je vois un vrai potentiel commercial dans l’outil d’enquête. Une équipe pourrait retrouver ce que son agent savait au moment de décider, puis essayer de lui donner tort sans lui souffler la suite de l’histoire.
