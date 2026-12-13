# Logarn: Local Legends

## Project architecture

```mermaid
flowchart TD
    Browser[Browser]
    HTML[index.html]
    Entry[src/main.ts]
    Styles[src/style.css]
    Three[Three.js scene and renderer]
    Game[Activities and interaction logic]
    Assets[public/assets]

    Browser --> HTML
    HTML -->|loads| Entry
    Entry -->|imports| Styles
    Entry -->|creates| Three
    Entry -->|defines| Game
    Three -->|renders into| Canvas[world canvas]
    Entry -->|loads| Assets
```

## Development

```sh
npm install
npm run dev
```

Create a production build with `npm run build`.