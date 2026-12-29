# Connect your own Dot or MCP client

Polylolz does not need Christopher's Dot, any private account, a hosted Kinmade service, or a Polymarket account. The tools below operate on the **synthetic offline demonstration** and the published notebook only.

## 1. Start with a connected computer (no MCP setup)

Install Node.js 24.15+ and download this repository:

```sh
git clone https://github.com/kinmadebusiness/polylolz.git
cd polylolz
node ui/server.mjs
```

Open your Dot in ChatGPT and enable access to the computer containing the checkout, if this capability is available in your account/workspace. See [Connect computers and apps to your dot](https://learn.chatgpt.com/docs/dots/computers-and-apps). The computer must be online when the Dot needs to access it.

Give the Dot the local project path and this prompt:

> Open my local Polylolz checkout. Run `node demo.mjs`, inspect the fixed fictional snapshot, and compare the two interpretations in the same context. Explain which evidence is decisive, what could demonstrate the contrary, and why the conclusion changes. Then use the local interface at http://127.0.0.1:4173/polylolz/ to explore the evidence and its timestamps. All data is fictional; do not connect accounts, submit orders or use external market access.

For a Dot using its own cloud computer, clone the public repo there instead, subject to the user's available computer and network permissions. Loopback refers to the computer running the UI, not another device.

## 2. Connect a Dot through a real MCP server

This folder includes an optional, read-only MCP bridge using the Model Context Protocol SDK. It exposes seven bounded tools:

| Tool | Purpose |
| --- | --- |
| `polylolz_catalog` | Read or search the fictional market catalogue. |
| `polylolz_market_snapshot` | Get a synthetic contract, its rules, and the selected outcome's recorded history. |
| `polylolz_topics` | Discover the example dossiers. |
| `polylolz_evidence` | Read a dossier with an optional as-of time. |
| `polylolz_search_evidence` | Find matching observation and document versions with a cutoff. |
| `polylolz_compare_hypotheses` | Run the published notebook on the same fictional snapshot under two fixed counterfactual assumptions. |
| `polylolz_weather_replay` | Inspect the synthetic weather timeline. |

Every tool is annotated as read-only, operates on a closed local dataset, and marks results `SYNTHETIC_OFFLINE_DEMO`. There is no tool for a wallet, account, live data collection, order or private agent dispatch.

Install the optional MCP bridge dependencies:

```sh
cd mcp
npm install
npm test
npm start
```

The server listens on **http://127.0.0.1:8787/mcp** by default. It binds to loopback, not a public interface. This is separate from the UI server at port 4173.

To make it available in ChatGPT, follow the current official [Connect and test your plugin](https://developers.openai.com/plugins/deploy/connect-chatgpt) guide:

1. Use a **Secure MCP Tunnel** for the local server. Alternatively deploy a separate, properly secured HTTPS MCP endpoint that you operate. Do not send private credentials or expose a real local database.
2. In ChatGPT Plugins, select the option to add a custom MCP server, where your account and workspace allow it. Enter the endpoint with its `/mcp` path and name the plugin Polylolz Demo.
3. Review the seven listed tools, install/enable the plugin, and enable its use by your Dot via its connected plugins if this is supported by your account. The Dot uses only the app permissions it receives. See [Meet dots](https://learn.chatgpt.com/docs/dots).
4. Ask the Dot to list the fictional topics and compare the two hypotheses. It should report one estimated paper fill for the first synthetic hypothesis and zero for the stress case, clearly stating that neither result is a real order or proven return.

The HTTP server and stdio transport are tested locally with the official MCP SDK client. We do not provision a tunnel or hosted server for you, and no account-specific Dot/plugin setup has been tested by this repository. Availability of custom plugins depends on plan, workspace policy and current ChatGPT features.

### Codex and other stdio MCP clients

Use `node /absolute/path/to/polylolz/mcp/server.mjs --stdio` as the MCP command (after installing the optional dependencies). For Codex, follow the current [Model Context Protocol setup](https://learn.chatgpt.com/docs/extend/mcp) guide. In an MCP client that supports stdio, point its command to Node and the argument to the absolute script path with `--stdio`. If you are using Dot via ChatGPT Plugins, use the supported Secure MCP Tunnel or your own HTTPS endpoint as described above; a bare localhost address is not generally reachable from ChatGPT's cloud.

## En français

**Deux moyens d'utiliser Polylolz avec ton propre Dot :** relier l'ordinateur qui contient le projet puis lui demander d'exécuter l'exemple, ou installer la passerelle MCP facultative pour qu'il dispose de sept outils en lecture seule.

Dans les deux cas, on travaille uniquement sur les données fictives de la démonstration ; aucune connexion au compte de Christopher, au Dotlolz personnel, à un portefeuille ou à un service de marché réel. Une connexion MCP nécessite la configuration de son propre tunnel privé ou endpoint HTTPS, puis l'installation du plugin dans ChatGPT lorsque son compte le permet.
