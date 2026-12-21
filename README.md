# Polylolz

An offline research notebook for prediction markets. Freeze one observation and vary the assumption, keeping the clock, book and costs identical.

**Node.js 24.15+ · MIT · Offline**

```sh
node demo.mjs
node --test
```

Run from the repository root. No install, keys, remote services or model calls required. All examples use synthetic data.

## A question worth asking twice

The demo captures a fictional match and a quote at 0.20. With an assumed payout of 0.50, the model finds a hypothetical fill. Change the payout to 0.10 and it refuses the same book. The difference comes entirely from the assumption. Neither figure is a probability forecast.

```js
import { Notebook } from './src/notebook.mjs';
import { example } from './demo.mjs';

const db = new Notebook();
db.capture('case-1', example);
db.note('case-1', 'Would the same decision survive a lower payout?');
console.log(db.inspect('case-1', 0.1).assessment);
console.log(db.inspect('case-1').notes);
db.close();
```

Use a private SQLite path as the constructor argument to keep notes across sessions. A duplicate snapshot ID is rejected. Each inspection starts from the original captured trial. For sequential simulations, use the pure functions in [paper-engine](src/paper-engine.mjs) and retain the state returned by each decision.

## Boundaries

The input contains a synthetic trial, signal, order book, fee assumptions and an observation time. Source URLs are strings used for validation. No requests are issued. The engine can reject stale prices, incomplete evidence or insufficient liquidity. A simulation cannot establish actual execution. The research extract excludes live services, user data, account connectors, wallets and order submission.

## En français

Cette version locale permet de revenir sur une décision sans réécrire les observations initiales. Le carnet conserve les hypothèses et les notes. Les deux scénarios de la démo ne diffèrent que par la valeur de règlement supposée. Les prix et les montants sont fictifs. Aucun compte n’est nécessaire.
